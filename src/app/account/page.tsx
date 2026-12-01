"use client";
import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { rightsRequestSchema } from "@/lib/validation";

type Kind = "access" | "correction" | "erasure" | "grievance" | "withdraw_consent";

export default function Account() {
  const [email, setEmail] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("access");
  const [details, setDetails] = useState("");
  const [msg, setMsg] = useState("");
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    getSupabase().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  async function submitRequest() {
    const parsed = rightsRequestSchema.safeParse({ kind, details });
    if (!parsed.success) return setMsg(parsed.error.issues[0]?.message ?? "Invalid request");
    const { error } = await getSupabase().from("rights_requests").insert(parsed.data);
    setMsg(error ? "Could not submit. Please try again." : "Request received. We respond within the legal deadline and confirm by email.");
  }

  async function enrolMfa() {
    const { data, error } = await getSupabase().auth.mfa.enroll({ factorType: "totp" });
    if (error) return setMsg("Could not start MFA enrolment.");
    setQr(data.totp.qr_code);
  }

  if (!email) return <p>Please <a href="/login/" className="underline">sign in</a> to manage your data.</p>;

  return (
    <>
      <h1 className="text-2xl font-semibold">Your account and data rights</h1>
      <p className="mt-2">Signed in as {email}</p>
      <h2 className="mt-8 text-xl font-semibold">Two-factor authentication</h2>
      <button type="button" onClick={enrolMfa} className="mt-2 rounded border px-3 py-1">Set up an authenticator app</button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr && <img src={qr} alt="QR code to scan with your authenticator app" className="mt-3 h-48 w-48" />}
      <h2 className="mt-8 text-xl font-semibold">Make a request</h2>
      <label htmlFor="kind" className="mt-2 block font-medium">Request type</label>
      <select id="kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="mt-1 rounded border px-3 py-2">
        <option value="access">Access my data</option>
        <option value="correction">Correct my data</option>
        <option value="erasure">Erase my data</option>
        <option value="withdraw_consent">Withdraw consent</option>
        <option value="grievance">Raise a grievance</option>
      </select>
      <label htmlFor="details" className="mt-4 block font-medium">Details</label>
      <textarea id="details" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} className="mt-1 w-full rounded border px-3 py-2" />
      <button type="button" onClick={submitRequest} className="mt-3 rounded bg-neutral-900 px-4 py-2 text-white">Submit request</button>
      <p role="status" className="mt-3">{msg}</p>
    </>
  );
}
