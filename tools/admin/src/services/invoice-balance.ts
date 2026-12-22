import type { DocumentData } from '@google-cloud/firestore';

// Older invoices may only have the total and prior payments.
export function outstandingBalance(invoice: DocumentData): number {
  if (invoice.paymentStatus === 'paid') {
    return 0;
  }
  return invoice.remainingBalance ?? Math.max(0, invoice.amount - (invoice.paidAmount ?? 0));
}
