import { readCharge, verifyCharge } from '../../src/services/rav-kav-charge';
import { needsReview } from '../../src/services/llms';
import { normalizeExtraction } from '../../src/services/llms/utils';

const text = [
  'השיכר רושיא',
  'וק-בר סיטרכ',
  '200₪ הניעטה םוכס',
  '219.43₪ הניעט רחאל הרתי',
  'בויח',
  '169.49₪ :מ"עמ אלל ביוחש םוכס',
  '30.51₪ :מ"עמ',
  '200₪ :ביוחש םוכס',
].join('\r\n');
const model = normalizeExtraction({
  vendor_name: 'רב-קו',
  subtotal: 200,
  total_amount: 230.51,
  vat_amount: 30.51,
  currency: 'ILS',
  confidence: 0.9,
});

it('takes the explicit charge, not a balance or a second VAT addition', () => {
  expect(readCharge(text)).toEqual({
    total_amount: 200,
    subtotal: 169.49,
    vat_amount: 30.51,
    currency: 'ILS',
  });
});
it('reads logical Hebrew label order without reversing digits', () => {
  expect(
    readCharge(
      'אישור רכישה\nכרטיס רב-קו\nסכום הטעינה 50₪\nחיוב\nסכום שחויב ללא מע"מ: 42.37₪\nמע"מ: 7.63₪\nסכום שחויב: 50₪'
    )
  ).toMatchObject({ total_amount: 50, vat_amount: 7.63 });
});
it.each([
  '',
  text + '\n' + text,
  text.replace('169.49', '169.48'),
  text.replace('200₪', '250₪'),
  text.replace('30.51₪', '-30.51₪'),
  text.replace('וק-בר', 'other'),
])('ignores incomplete, ambiguous or inconsistent receipts %#', (input) => {
  expect(readCharge(input)).toBeNull();
});
it('flags even internally consistent amounts when a Rav-Kav scan cannot be verified', async () => {
  const checked = await verifyCharge(model);
  expect(checked).toMatchObject({ ...model, chargeVerified: false });
  expect(needsReview(checked)).toBe(true);
});
it('leaves unrelated receipts alone', async () => {
  const other = { ...model, vendor_name: 'Example' };
  expect(await verifyCharge(other)).toBe(other);
});
