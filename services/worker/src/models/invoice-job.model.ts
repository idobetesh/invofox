/**
 * Invoice Job Model
 * Schema for 'invoice_jobs' collection (processed invoices for expenses reports)
 *
 * CRITICAL DIFFERENCES from generated_invoices:
 * - Uses 'telegramChatId' NOT 'chatId'
 * - Uses 'vendorName' NOT 'customerName'
 * - Uses 'totalAmount' NOT 'amount'
 * - Date format: "2026-01-18" NOT "18/01/2026"
 */

import { z } from 'zod';
import type { Firestore, Timestamp } from '@google-cloud/firestore';
import { INVOICE_JOBS_COLLECTION } from '../../../../shared/collections';

/**
 * Zod schema for invoice_jobs collection (expenses)
 * Validates structure at runtime and provides type inference
 */
export const InvoiceJobSchema = z.object({
  // Identifiers - NOTE: Uses 'telegramChatId' not 'chatId'!
  telegramChatId: z.number(), // ⚠️ DIFFERENT from generated_invoices (which uses chatId)!
  telegramMessageId: z.number(),
  telegramFileId: z.string(),

  // Status
  status: z.enum([
    'pending',
    'processing',
    'processed',
    'failed',
    'pending_retry',
    'pending_decision',
  ]),
  lastStep: z.enum(['download', 'drive', 'llm', 'sheets', 'ack']).optional(),
  attempts: z.number().default(0),

  // Extracted data - ALL optional fields are nullable to handle incomplete Firestore data
  vendorName: z.string().nullable().optional(), // ⚠️ DIFFERENT from generated_invoices (which uses customerName)!
  totalAmount: z.number().nullable().optional(), // ⚠️ DIFFERENT from generated_invoices (which uses amount)!
  chargeVerified: z.boolean().optional(),
  subtotal: z.number().nullable().optional(),
  vatAmount: z.number().nullable().optional(),
  currency: z.string().nullable().default('ILS'),
  invoiceNumber: z.string().nullable().optional(),
  invoiceDate: z.string().nullable().optional(), // ⚠️ Format is "2026-01-18" NOT "18/01/2026"!
  category: z.string().nullable().optional(),
  confidence: z.number().nullable().optional(),

  // Storage - ALL optional fields are nullable
  driveFileId: z.string().nullable().optional(),
  driveLink: z.string().nullable().optional(),
  sheetRowId: z.number().nullable().optional(),

  // Metadata - ALL optional fields are nullable
  chatTitle: z.string().nullable().optional(),
  uploaderUsername: z.string().nullable().optional(),
  uploaderFirstName: z.string().nullable().optional(),
  receivedAt: z.string(), // ISO timestamp
  createdAt: z.custom<Timestamp>(),
  updatedAt: z.custom<Timestamp>(),

  // Duplicate detection fields
  decisionAction: z.enum(['keep_both', 'delete_new']).optional(),
  duplicateKept: z.boolean().optional(),
  duplicateOfJobId: z.string().nullable().optional(),
  llmProvider: z.enum(['gemini', 'openai']).nullable().optional(),
  totalTokens: z.number().nullable().optional(),
  costUSD: z.number().nullable().optional(),
});

export type InvoiceJob = z.infer<typeof InvoiceJobSchema>;

/**
 * Firestore converter for type-safe reads/writes
 */
export const invoiceJobConverter = {
  toFirestore: (data: InvoiceJob) => data,
  fromFirestore: (snapshot: FirebaseFirestore.QueryDocumentSnapshot): InvoiceJob => {
    const data = snapshot.data();
    return InvoiceJobSchema.parse(data);
  },
};

/**
 * Collection reference with type safety
 * @example
 * const collection = getInvoiceJobsCollection(db);
 * const snapshot = await collection
 *   .where('telegramChatId', '==', chatId)  // Autocomplete works!
 *   .where('status', '==', 'processed')
 *   .get();
 */
export function getInvoiceJobsCollection(db: Firestore) {
  return db.collection(INVOICE_JOBS_COLLECTION).withConverter(invoiceJobConverter);
}
