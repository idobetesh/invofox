import { createServer } from 'node:http';
import express from 'express';
import request from 'supertest';
import { requireAuth } from '../../src/middlewares/auth.middleware';
import { ocrPreview } from '../../src/routes/ocr-preview';
import {
  INVOICE_EXTRACTION_PROMPT,
  INVOICE_EXTRACTION_PROMPT_META,
} from '../../../../services/worker/src/services/llms/prompts';
import {
  getPDFInfo,
  convertPDFToImages,
} from '../../../../services/worker/src/services/pdf.service';

jest.mock('../../../../services/worker/src/services/pdf.service');

const app = express();
app.use('/preview', requireAuth('test'), ocrPreview);
const server = createServer(app);
beforeAll((done) => {
  server.listen(0, '127.0.0.1', done);
});
afterAll((done) => {
  server.close(done);
});

const headers = { Authorization: 'Bearer test', 'X-OCR-Preview': '1' };
const file =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const pdf = Buffer.from('%PDF-test').toString('base64');
const initial = process.env.OPENAI_API_KEY;
const mockFetch = jest.fn();
const realFetch = global.fetch;
const post = (input = file, prompt = 'test JSON') =>
  request(server).post('/preview').set(headers).send({ file: input, prompt });
function respond(fields: object) {
  mockFetch.mockResolvedValueOnce(
    Response.json({
      choices: [{ message: { content: JSON.stringify(fields) } }],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
    })
  );
}
beforeEach(() => {
  process.env.OPENAI_API_KEY = 'sk-test-preview';
  global.fetch = mockFetch;
  mockFetch.mockReset();
});
afterEach(() => {
  global.fetch = realFetch;
  if (initial === undefined) {
    delete process.env.OPENAI_API_KEY;
  } else {
    process.env.OPENAI_API_KEY = initial;
  }
});

test('requires configured admin auth and a same-origin preview request', async () => {
  await request(server).post('/preview').send({ file }).expect(401);
  await post().set('Origin', 'https://example.org').expect(403);
  await request(server).post('/preview').set('Authorization', 'Bearer test').expect(403);
  expect(mockFetch).not.toHaveBeenCalled();
});
test('exposes the prompt without exposing credentials and fails closed without a key', async () => {
  delete process.env.OPENAI_API_KEY;
  const res = await request(server).get('/preview').set(headers).expect(200);
  expect(res.body).toEqual({
    configured: false,
    prompt: INVOICE_EXTRACTION_PROMPT,
    promptMeta: INVOICE_EXTRACTION_PROMPT_META,
  });
  await post().expect(503);
  expect(mockFetch).not.toHaveBeenCalled();
});
function expectPreviewSystemPrompt() {
  const messages = JSON.parse(mockFetch.mock.calls[0][1].body).messages;
  expect(messages).toHaveLength(2);
  expect(messages[0]).toEqual({ role: 'system', content: 'test JSON' });
  expect(messages[1].role).toBe('user');
  expect(messages[1].content[0].text).toMatch(/^Extract invoice data from/);
}

test('uses temporary prompt only for this run and normalizes fields through the worker', async () => {
  respond({ total_amount: 123, currency: 'usd', confidence: 0.9 });
  const res = await post().expect(200);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.body).toMatchObject({
    decision: 'Accepted',
    pages: 1,
    modelExtraction: { currency: 'usd', total_amount: 123 },
    extraction: { currency: 'USD', total_amount: 123 },
    usage: { totalTokens: 12 },
  });
  expect(res.text).not.toContain(file);
  expectPreviewSystemPrompt();
  respond({ confidence: 0.3 });
  const next = await post(file, INVOICE_EXTRACTION_PROMPT).expect(200);
  expect(next.body.decision).toBe('Needs review');
  expect(JSON.parse(mockFetch.mock.calls[1][1].body).messages[0].content).toBe(
    INVOICE_EXTRACTION_PROMPT
  );
});
test('sends all PDF pages together and reports rejection', async () => {
  jest.mocked(getPDFInfo).mockResolvedValue({ pageCount: 2, isEncrypted: false });
  jest.mocked(convertPDFToImages).mockResolvedValue(
    [1, 2].map((pageNumber) => ({
      pageNumber,
      buffer: Buffer.from(file, 'base64'),
      extension: 'png',
    }))
  );
  respond({ is_invoice: false, rejection_reason: 'unrelated' });
  const res = await post(pdf).expect(200);
  expect(res.body.modelExtraction.rejection_reason).toBe('unrelated');
  expect(res.body).toMatchObject({ decision: 'Rejected', pages: 2 });
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expectPreviewSystemPrompt();
  expect(JSON.parse(mockFetch.mock.calls[0][1].body).messages[1].content).toHaveLength(3);
});
test('rejects unsupported, oversized, encrypted or long inputs before extraction', async () => {
  await post('YWJj').expect(415);
  await post(file, ' ').expect(400);
  await post(Buffer.alloc(10 * 1024 * 1024 + 1).toString('base64')).expect(413);
  jest
    .mocked(getPDFInfo)
    .mockResolvedValueOnce({ pageCount: 6, isEncrypted: false })
    .mockResolvedValueOnce({ pageCount: 0, isEncrypted: true });
  await post(pdf).expect(422);
  await post(pdf).expect(422);
  expect(mockFetch).not.toHaveBeenCalled();
});
test('does not leak provider errors', async () => {
  mockFetch.mockResolvedValueOnce(
    Response.json({ error: { message: 'sensitive' } }, { status: 401 })
  );
  const res = await post().expect(502);
  expect(res.text).not.toContain('sensitive');
});

test('does not accept an unverified Rav-Kav image even when the numbers add up', async () => {
  respond({
    is_invoice: true,
    vendor_name: 'רב-קו',
    subtotal: 200,
    vat_amount: 30.51,
    total_amount: 230.51,
    confidence: 0.9,
    chargeVerified: true,
  });
  const res = await post().expect(200);
  expect(res.body).toMatchObject({
    decision: 'Needs review',
    extraction: { chargeVerified: false, total_amount: 230.51 },
  });
});

test('limits repeated uploads before OCR while keeping prompt reads available', async () => {
  const first = await post('').expect(400);
  expect(first.headers['ratelimit-limit']).toBe('30');
  for (let remaining = Number(first.headers['ratelimit-remaining']); remaining > 0; remaining--) {
    await post('').expect(400);
  }
  const blocked = await post().expect(429);
  expect(blocked.headers['retry-after']).toBeDefined();
  expect(mockFetch).not.toHaveBeenCalled();
  await request(server).get('/preview').set(headers).expect(200);
});
