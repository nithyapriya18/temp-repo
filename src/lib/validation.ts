import { z } from "zod";

// Every input is validated on the client for UX AND enforced again in Postgres
// (CHECK constraints + RLS). Never trust the client alone.
const cleanText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, "Required")
    .max(max, `Max ${max} characters`)
    .refine((v) => !/[<>]/.test(v), "Angle brackets are not allowed");

export const enquirySchema = z.object({
  name: cleanText(120),
  email: z.email("Enter a valid email").max(254),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ]{7,16}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("")),
  message: cleanText(2000),
  // DPDP / GDPR: consent must be explicit, specific and recorded with the notice version.
  consent: z.literal(true, { error: "Please agree to the privacy notice" }),
  noticeVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type Enquiry = z.infer<typeof enquirySchema>;

export const rightsRequestSchema = z.object({
  kind: z.enum(["access", "correction", "erasure", "grievance", "withdraw_consent"]),
  details: cleanText(2000),
});

export const PRIVACY_NOTICE_VERSION = "2026-11-26";

// Showcase products (lead magnets): email + purpose-specific consent; marketing updates are a separate, optional opt-in.
export const leadSchema = z.object({
  email: z.email("Enter a valid email").max(254),
  sourceTool: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
  consent: z.literal(true, { error: "Please agree so we can email you the result" }),
  marketingConsent: z.boolean().default(false),
  noticeVersion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type Lead = z.infer<typeof leadSchema>;
