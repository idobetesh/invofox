import { rateLimit } from 'express-rate-limit';
import { verifyCharge } from '../../../../services/worker/src/services/rav-kav-charge';
import express from 'express';
import {
  INVOICE_EXTRACTION_PROMPT,
  INVOICE_EXTRACTION_PROMPT_META,
} from '../../../../services/worker/src/services/llms/prompts';
import {
  extractInvoiceData,
  extractInvoiceDataMulti,
} from '../../../../services/worker/src/services/llms/openai';
import { needsReview } from '../../../../services/worker/src/services/llms';
import { AuthError, RateLimitError } from '../../../../services/worker/src/services/llms/types';
import {
  getPDFInfo,
  convertPDFToImages,
} from '../../../../services/worker/src/services/pdf.service';
import { convertHEICToJPEG } from '../../../../services/worker/src/services/heic.service';

export const ocrPreview = express.Router();
const maxBytes = 10 * 1024 * 1024;
let busy = false;

ocrPreview.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // Block cross-site form submissions even when local admin auth is disabled.
  if (
    req.get('X-OCR-Preview') !== '1' ||
    (req.get('Origin') && req.get('Origin') !== 'http://' + req.get('Host'))
  ) {
    return res.status(403).json({ error: 'Use the local OCR Test page.' });
  }
  next();
});

ocrPreview.get('/', (_req, res) => {
  res.json({
    prompt: INVOICE_EXTRACTION_PROMPT,
    promptMeta: INVOICE_EXTRACTION_PROMPT_META,
    configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
  });
});

function imageType(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return 'png';
  }
  if (data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) {
    return 'jpeg';
  }
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  if (/^ftyp(heic|heix|mif1|hevc)/.test(data.toString('ascii', 4, 12))) {
    return 'heic';
  }
  return null;
}

const previewLimit = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: 'draft-6',
  legacyHeaders: false,
  message: { error: 'OCR preview limit reached. Try again in a minute.' },
});
const parseUpload = express.json({ limit: '14mb', inflate: false });

ocrPreview.post('/', previewLimit, parseUpload, async (req, res) => {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return res
      .status(503)
      .json({ error: 'Set OPENAI_API_KEY in tools/admin/.env and restart admin.' });
  }
  if (busy) {
    return res.status(429).json({ error: 'A preview is already running. Please wait.' });
  }
  const { file, prompt } = req.body ?? {};
  if (
    typeof file !== 'string' ||
    !file ||
    typeof prompt !== 'string' ||
    !prompt.trim() ||
    prompt.length > 32000
  ) {
    return res
      .status(400)
      .json({ error: 'Provide a document and a prompt of up to 32,000 characters.' });
  }
  const data = Buffer.from(file, 'base64');
  if (data.length > maxBytes) {
    return res.status(413).json({ error: 'Choose a file up to 10 MB.' });
  }
  if (data.toString('base64') !== file) {
    return res.status(400).json({ error: 'Invalid file encoding.' });
  }
  busy = true;
  try {
    const pdf = data.toString('ascii', 0, 5) === '%PDF-';
    let extension = imageType(data);
    let pdfTitle: string | undefined;
    let pages = [data as Buffer];
    if (pdf) {
      const info = await getPDFInfo(data);
      pdfTitle = info.title;
      if (info.isEncrypted || !info.pageCount || info.pageCount > 5) {
        return res.status(422).json({ error: 'Choose an unlocked PDF with 1–5 pages.' });
      }
      try {
        pages = (await convertPDFToImages(data, info.pageCount)).map((page) => page.buffer);
        if (pages.length !== info.pageCount) {
          throw new Error();
        }
      } catch {
        return res.status(422).json({
          error:
            'PDF rendering failed. Check the PDF and install GraphicsMagick and Ghostscript locally.',
        });
      }
      extension = 'png';
    } else if (extension === 'heic') {
      const converted = await convertHEICToJPEG(data);
      pages = [converted.buffer];
      extension = converted.extension;
    }
    if (!extension) {
      return res.status(415).json({ error: 'Unsupported document format.' });
    }
    const options = { apiKey, prompt };
    try {
      const {
        extraction: model,
        modelExtraction,
        usage,
      } = pdf
        ? await extractInvoiceDataMulti(pages, extension, options)
        : await extractInvoiceData(pages[0], extension, options);
      const extraction = await verifyCharge(
        model,
        pdf && pages.length === 1 ? data : undefined,
        pdfTitle
      );
      const decision = !extraction.is_invoice
        ? 'Rejected'
        : needsReview(extraction)
          ? 'Needs review'
          : 'Accepted';
      return res.json({
        extraction,
        usage,
        decision,
        pages: pages.length,
        modelExtraction,
      });
    } catch (error) {
      if (error instanceof AuthError) {
        return res.status(502).json({ error: 'OpenAI rejected the configured key.' });
      }
      if (error instanceof RateLimitError) {
        return res.status(429).json({ error: 'OpenAI rate limit reached. Try again later.' });
      }
      return res
        .status(502)
        .json({ error: 'Extraction failed. Check the document and prompt JSON instructions.' });
    }
  } catch {
    return res
      .status(422)
      .json({ error: 'Could not read this document. Try another file or convert it to PNG.' });
  } finally {
    busy = false;
  }
});

// Body parser errors may include the entire submitted document.
ocrPreview.use(((err, _req, res, _next) => {
  res
    .status(err.status === 413 ? 413 : 400)
    .json({ error: 'Invalid request. Choose a file up to 10 MB.' });
}) as express.ErrorRequestHandler);
