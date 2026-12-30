import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

export function findings(row) {
  const { kind, status, file, sheetMatches, total, paid, remaining, paymentStatus } = row;
  if (!['upload', 'invoice', 'receipt', 'invoice_receipt'].includes(kind))
    throw Error('Unknown record kind');
  if (kind === 'upload') {
    if (row.lastStep === 'rejected' || row.legacyDiscard === true) return ['excluded'];
    if (status === 'processing') {
      if (!Number.isFinite(row.ageMinutes) || row.ageMinutes < 0) return ['ageUnknown'];
      return [row.ageMinutes >= 10 ? 'possiblyStale' : 'processing'];
    }
    if (status !== 'processed')
      return [
        ['pending_decision', 'failed', 'pending_retry', 'pending'].includes(status)
          ? status
          : 'statusUnknown',
      ];
  }
  const result = [];
  if (file !== 'present') result.push(file === 'missing' ? 'missingFile' : 'fileUnknown');
  if (sheetMatches !== 'skip') {
    if (!Number.isSafeInteger(sheetMatches) || sheetMatches < 0) result.push('sheetUnknown');
    else if (sheetMatches === 0) result.push('missingRow');
    else if (sheetMatches > 1) result.push('multipleRows');
  } else result.push('sheetSkipped');
  if (kind === 'invoice') {
    if (![total, paid, remaining].every(Number.isSafeInteger)) result.push('balanceUnknown');
    else {
      if (paid < 0 || remaining < 0 || paid + remaining !== total) result.push('balanceMismatch');
      const expected = remaining === 0 ? 'paid' : paid === 0 ? 'unpaid' : 'partial';
      if (paymentStatus != null && paymentStatus !== expected) result.push('statusMismatch');
    }
  }
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const counts = { records: 0 };
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    try {
      for (const key of findings(JSON.parse(line))) counts[key] = (counts[key] ?? 0) + 1;
      counts.records++;
    } catch {
      throw Error('Invalid input record ' + (counts.records + 1));
    }
  }
  console.log(JSON.stringify(counts));
}
