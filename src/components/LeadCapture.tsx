"use client";
import { useState, type FormEvent } from "react";
import { leadSchema, PRIVACY_NOTICE_VERSION } from "@/lib/validation";
import { getSupabase } from "@/lib/supabase";

/** Email capture for showcase products. DPDP/GDPR: explicit, specific, recorded, withdrawable; marketing is a separate unticked opt-in. */
export function LeadCapture({ sourceTool, cta = "Email me the result" }: { sourceTool: string; cta?: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const parsed = leadSchema.safeParse({
      email: f.get("lead-email"),
      sourceTool,
      consent: f.get("lead-consent") === "on",
      marketingConsent: f.get("lead-marketing") === "on",
      noticeVersion: PRIVACY_NOTICE_VERSION,
    });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the form"); return; }
    setError(""); setState("sending");
    const { error: dbError } = await getSupabase().from("leads").insert({
      email: parsed.data.email,
      source_tool: parsed.data.sourceTool,
      marketing_consent: parsed.data.marketingConsent,
      consent_notice_version: parsed.data.noticeVersion,
    });
    setState(dbError ? "error" : "sent");
  }

  if (state === "sent") return <p role="status">Done. Check your inbox. Every email has a one-click unsubscribe.</p>;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3" aria-label="Get the result by email">
      <label htmlFor="lead-email" className="block font-medium">Email</label>
      <input id="lead-email" name="lead-email" type="email" autoComplete="email" required className="w-full rounded border border-neutral-400 px-3 py-2" />
      <div className="flex items-start gap-2">
        <input id="lead-consent" name="lead-consent" type="checkbox" className="mt-1" />
        <label htmlFor="lead-consent">Email me this result. My email is used only for that, as in the <a href="/privacy/" className="underline">privacy notice</a>; I can withdraw any time.</label>
      </div>
      <div className="flex items-start gap-2">
        <input id="lead-marketing" name="lead-marketing" type="checkbox" className="mt-1" />
        <label htmlFor="lead-marketing">Optional: occasional Studio NPV updates (new free tools, about once a month).</label>
      </div>
      {error && <p className="text-red-700">{error}</p>}
      <button type="submit" disabled={state === "sending"} className="rounded bg-neutral-900 px-4 py-2 text-white">{state === "sending" ? "Sending…" : cta}</button>
      <p role="status">{state === "error" ? "Something went wrong. Please try again." : ""}</p>
    </form>
  );
}
