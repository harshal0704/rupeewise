import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const nonNegativeNumber = z.coerce
  .number()
  .min(0)
  .refine(Number.isFinite, 'Must be finite');

export const itrDocumentPatchSchema = z.object({
  assessmentYear: z.string().max(10).optional(),
  financialYear: z.string().max(10).optional(),
  fileName: z.string().trim().min(1).max(200).optional(),
  fileSize: nonNegativeNumber.optional(),
  fileType: z.string().max(60).optional(),
  fileUrl: z.string().max(500).optional(),
  blobKey: z.string().max(500).optional(),
  filingStatus: z.enum(['Filed', 'Pending', 'Processing', 'Error']).optional(),
  extractedData: z.record(z.string(), z.unknown()).optional(),
  aiSummary: z.string().max(4000).optional(),
});

export const invoicePatchSchema = z.object({
  fileName: z.string().trim().min(1).max(200).optional(),
  fileUrl: z.string().max(500).optional(),
  blobKey: z.string().max(500).optional(),
  fileType: z.string().max(60).optional(),
  vendorName: z.string().trim().max(160).optional(),
  invoiceNumber: z.string().trim().max(80).optional(),
  invoiceDate: isoDate.optional(),
  dueDate: isoDate.optional(),
  subtotal: nonNegativeNumber.optional(),
  taxAmount: nonNegativeNumber.optional(),
  totalAmount: nonNegativeNumber.optional(),
  currency: z.string().max(5).optional(),
  gstNumber: z.string().max(30).optional(),
  lineItems: z.array(z.record(z.string(), z.unknown())).optional(),
  category: z.string().max(60).optional(),
  expenseType: z.enum(['Business', 'Personal', 'Mixed']).optional(),
  status: z.enum(['Draft', 'Approved', 'Rejected', 'Booked']).optional(),
  journalEntry: z.string().max(1000).optional(),
  anomalyFlag: z.boolean().optional(),
  anomalyReason: z.string().max(500).optional(),
});
