import { describe, expect, it } from "vitest";
import { enquirySchema, rightsRequestSchema, PRIVACY_NOTICE_VERSION } from "@/lib/validation";

const good = {
  name: "Asha",
  email: "asha@example.com",
  phone: "+91 98765 43210",
  message: "Need online booking for my clinic",
  consent: true,
  noticeVersion: PRIVACY_NOTICE_VERSION,
};

describe("enquirySchema", () => {
  it("accepts a valid enquiry", () => expect(enquirySchema.safeParse(good).success).toBe(true));
  it("requires explicit consent", () => expect(enquirySchema.safeParse({ ...good, consent: false }).success).toBe(false));
  it("rejects markup", () => expect(enquirySchema.safeParse({ ...good, name: "<script>" }).success).toBe(false));
  it("rejects a bad email", () => expect(enquirySchema.safeParse({ ...good, email: "nope" }).success).toBe(false));
  it("caps message length", () => expect(enquirySchema.safeParse({ ...good, message: "a".repeat(2001) }).success).toBe(false));
});

describe("rightsRequestSchema", () => {
  it("only allows known request kinds", () =>
    expect(rightsRequestSchema.safeParse({ kind: "delete_everything", details: "x" }).success).toBe(false));
});

import { leadSchema } from "@/lib/validation";
describe("leadSchema (showcase email capture)", () => {
  const lead = { email: "a@example.com", sourceTool: "whatsapp-booking-roi", consent: true, noticeVersion: PRIVACY_NOTICE_VERSION };
  it("accepts a lead with consent; marketing defaults to off", () => {
    const r = leadSchema.safeParse(lead);
    expect(r.success && r.data.marketingConsent).toBe(false);
  });
  it("requires the purpose consent", () => expect(leadSchema.safeParse({ ...lead, consent: false }).success).toBe(false));
  it("rejects a bad tool slug", () => expect(leadSchema.safeParse({ ...lead, sourceTool: "Bad Tool" }).success).toBe(false));
});
