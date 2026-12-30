import { execFile } from 'node:child_process';
import type { InvoiceExtraction } from './llms/types';

// Ghostscript txtwrite can emit Hebrew labels in visual order. Reverse only
// the label for comparison, never the digits or the decimal point.
export function readCharge(text: string) {
  const lines = text
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[״“”]/g, '"')
    .replace(/־/g, '-')
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, ' '));
  const reverse = (label: string) => Array.from(label).reverse().join('');
  const has = (label: string) => lines.includes(label) || lines.includes(reverse(label));
  if (!has('אישור רכישה') || !has('כרטיס רב-קו') || !has('חיוב')) {
    return null;
  }

  function cents(label: string) {
    const key = label.replace(/ /g, '');
    const reversedKey = reverse(key);
    const matches = lines.filter((line) => {
      const name = line.replace(/[\d₪.:\s]/g, '');
      return name === key || name === reversedKey;
    });
    if (matches.length !== 1) {
      return null;
    }
    const line = matches[0];
    const value = line.startsWith(label)
      ? line.slice(label.length)
      : line.endsWith(reverse(label))
        ? line.slice(0, -label.length)
        : '';
    const match = value.trim().match(/^:?\s*(\d{1,6})(?:\.(\d{1,2}))?\s*₪\s*:?$/);
    return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
  }
  const subtotal = cents('סכום שחויב ללא מע"מ');
  const vat = cents('מע"מ');
  const total = cents('סכום שחויב');
  if (!subtotal || !vat || !total || subtotal + vat !== total || cents('סכום הטעינה') !== total) {
    return null;
  }
  return {
    subtotal: subtotal / 100,
    vat_amount: vat / 100,
    total_amount: total / 100,
    currency: 'ILS',
  };
}

function embeddedText(pdf: Buffer): Promise<string> {
  return new Promise((resolve) => {
    const gs = execFile(
      'gs',
      [
        '-q',
        '-dSAFER',
        '-dBATCH',
        '-dNOPAUSE',
        '-sDEVICE=txtwrite',
        '-dTextFormat=3',
        '-dFirstPage=1',
        '-dLastPage=1',
        '-sOutputFile=-',
        '-',
      ],
      { timeout: 3000, maxBuffer: 256 * 1024, encoding: 'utf8' },
      (error, text) => resolve(error ? '' : text)
    );
    gs.stdin?.on('error', () => resolve(''));
    gs.stdin?.end(pdf);
  });
}

export async function verifyCharge(
  model: InvoiceExtraction,
  singlePagePdf?: Buffer,
  title?: string
): Promise<InvoiceExtraction> {
  if (!model.is_invoice) {
    return model;
  }
  const ravKav = /רב[-־ ]?קו(?![א-ת])|rav[- ]?kav\b/i.test(model.vendor_name ?? '');
  if (!ravKav && title?.trim() !== 'אישור רכישה') {
    return model;
  }
  const text = singlePagePdf ? await embeddedText(singlePagePdf) : '';
  const charge = readCharge(text);
  if (charge && (!model.currency || model.currency === 'ILS')) {
    return { ...model, ...charge, chargeVerified: true };
  }
  return ravKav || /כרטיס רב[-־ ]קו|וק[-־ ]בר סיטרכ/.test(text)
    ? { ...model, chargeVerified: false }
    : model;
}
