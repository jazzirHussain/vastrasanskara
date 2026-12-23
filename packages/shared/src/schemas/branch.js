import { z } from 'zod';
import { email, gstin, ifsc, pan, phone, stateCode } from './common.js';

const prefix = z.string().trim().min(1).max(10);
const docPrefix = z.string().trim().regex(/^[A-Z0-9-]{1,6}$/, 'Use up to 6 capital letters, digits or -');

// A web address as the business writes it, e.g. www.example.com or https://example.com.
const website = z
  .string()
  .trim()
  .max(200)
  .regex(/^(https?:\/\/)?[^\s/]+\.[^\s/]+(\/\S*)?$/, 'Enter a web address, e.g. www.example.com');

const quotationPrefix = z.string().trim().regex(/^[A-Z0-9/-]{1,6}$/, 'Use up to 6 capital letters, digits, / or -');

/** PUT /v1/branch body. stateCode/GSTIN consistency is checked on the merged branch. */
export const branchPatchSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    legalName: z.string().trim().min(1).max(200),
    gstin: gstin.nullable(),
    stateCode,
    address: z.strictObject({
      line1: z.string().trim().max(200).default(''),
      line2: z.string().trim().max(200).default(''),
      city: z.string().trim().max(100).default(''),
      pincode: z.string().regex(/^\d{6}$/, 'Invalid PIN code').or(z.literal('')).default(''),
    }),
    phone: phone.nullable(),
    email: email.nullable(),
    website: website.nullable(),
    logoKey: z.string().max(300).nullable(),
    pan: pan.nullable(),
    bank: z.strictObject({
      accountName: z.string().trim().max(100).default(''),
      accountNumber: z.string().regex(/^\d{6,18}$/, 'Account number is 6 to 18 digits').or(z.literal('')).default(''),
      ifsc: ifsc.or(z.literal('')).default(''),
      bankName: z.string().trim().max(100).default(''),
    }),
    invoiceTerms: z.string().max(1000),
    signatureKey: z.string().max(300).nullable(),
    prefixes: z.strictObject({
      invoice: docPrefix,
      creditNote: docPrefix,
      receiptVoucher: docPrefix,
      receipt: docPrefix,
      refund: docPrefix,
      expense: prefix,
      order: prefix,
      quotation: quotationPrefix.optional(),
    }),
  })
  .partial();
