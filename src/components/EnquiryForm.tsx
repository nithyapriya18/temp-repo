"use client";
import { useState, type FormEvent } from "react";
import { enquirySchema, PRIVACY_NOTICE_VERSION } from "@/lib/validation";
import { getSupabase } from "@/lib/supabase";

type Status = { kind: "idle" | "sending" | "sent" | "error"; message?: string };

export function EnquiryForm() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const parsed = enquirySchema.safeParse({
      name: data.get("name"),
      email: data.get("email"),
      phone: data.get("phone") ?? "",
      message: data.get("message"),
      consent: data.get("consent") === "on",
      noticeVersion: PRIVACY_NOTICE_VERSION,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] = issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    setStatus({ kind: "sending" });
    const { error } = await getSupabase()
      .from("enquiries")
      .insert({
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone || null,
        message: parsed.data.message,
        consent_notice_version: parsed.data.noticeVersion,
      });
    // Never show raw database errors to visitors.
    setStatus(error ? { kind: "error", message: "Something went wrong. Please try again." } : { kind: "sent" });
  }

  if (status.kind === "sent") return <p role="status">Thanks. We will reply within one working day.</p>;

  const field = "mt-1 w-full rounded border border-neutral-400 px-3 py-2";
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" aria-describedby="form-status">
      <div>
        <label htmlFor="name" className="block font-medium">Name</label>
        <input id="name" name="name" autoComplete="name" required className={field} aria-invalid={!!errors.name} />
        {errors.name && <p className="text-red-700">{errors.name}</p>}
      </div>
      <div>
        <label htmlFor="email" className="block font-medium">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className={field} aria-invalid={!!errors.email} />
        {errors.email && <p className="text-red-700">{errors.email}</p>}
      </div>
      <div>
        <label htmlFor="phone" className="block font-medium">Phone (optional)</label>
        <input id="phone" name="phone" type="tel" autoComplete="tel" className={field} />
        {errors.phone && <p className="text-red-700">{errors.phone}</p>}
      </div>
      <div>
        <label htmlFor="message" className="block font-medium">How can we help?</label>
        <textarea id="message" name="message" rows={4} required className={field} aria-invalid={!!errors.message} />
        {errors.message && <p className="text-red-700">{errors.message}</p>}
      </div>
      <div className="flex items-start gap-2">
        <input id="consent" name="consent" type="checkbox" className="mt-1" />
        <label htmlFor="consent">
          I agree that my details are used only to reply to this enquiry, as described in the{" "}
          <a href="/privacy/" className="underline">privacy notice</a>. I can withdraw consent at any time.
        </label>
      </div>
      {errors.consent && <p className="text-red-700">{errors.consent}</p>}
      <button type="submit" disabled={status.kind === "sending"} className="rounded bg-neutral-900 px-4 py-2 text-white">
        {status.kind === "sending" ? "Sending…" : "Send"}
      </button>
      <p id="form-status" role="status">{status.kind === "error" ? status.message : ""}</p>
    </form>
  );
}
