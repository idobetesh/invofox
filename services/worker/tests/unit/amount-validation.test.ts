import logger from '../../src/logger';
import { needsReview } from '../../src/services/llms';
import { normalizeExtraction } from '../../src/services/llms/utils';

describe('printed amount checks', () => {
  const warn = jest.spyOn(logger, 'warn').mockImplementation(() => {});
  beforeEach(() => {
    warn.mockClear();
  });
  afterAll(() => {
    warn.mockRestore();
  });

  it.each([
    [169.49, 30.51, 200, false],
    [169.49, 30.5, 200, false],
    [169.49, 30.51, 30.51, true],
    [169.49, 30.51, 169.49, true],
    [169.49, 30.51, 219.43, true],
    [null, null, 21, false],
    [14.33, 0, 14.33, false],
    [0.1, 0.2, 0.3, false],
    [50, 7.5, null, false],
  ] as const)('net %s + tax %s vs total %s', (subtotal, vat_amount, total_amount, warning) => {
    const amounts = { subtotal, vat_amount, total_amount };
    const result = normalizeExtraction({ ...amounts, confidence: 0.9 });
    expect(result).toMatchObject(amounts);
    expect(needsReview(result)).toBe(warning || total_amount === null);
    expect(warn).toHaveBeenCalledTimes(warning ? 1 : 0);
    expect(result.confidence).toBe(0.9);
  });
  it.each(['רב-קו', 'רב קו אונליין', 'RavKav Online'])(
    'flags an apparently balanced missing VAT line for %s',
    (vendor_name) => {
      const result = normalizeExtraction({
        vendor_name,
        subtotal: 200,
        total_amount: 200,
        vat_amount: 0,
        confidence: 0.9,
      });
      expect(needsReview(result)).toBe(true);
      expect(warn).toHaveBeenCalledWith('Rav-Kav VAT breakdown missing or zero');
      expect(result.confidence).toBe(0.9);

      expect(result.vat_amount).toBe(0);
    }
  );
  it('does not raise low confidence on a mismatch', () => {
    expect(
      normalizeExtraction({ subtotal: 100, vat_amount: 20, total_amount: 20, confidence: 0.1 })
        .confidence
    ).toBe(0.1);
  });
});
