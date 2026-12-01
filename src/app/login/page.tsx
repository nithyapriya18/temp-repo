"use client";
import { useState } from "react";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sent" | "error">("idle");

  async function send() {
    const ok = z.email().safeParse(email);
    if (!ok.success) return setState("error");
    // Email OTP / magic link with PKCE. Rate limits and CAPTCHA are enforced by Supabase Auth.
    const { error } = await getSupabase().auth.signInWithOtp({
      email: ok.data,
      options: { emailRedirectTo: `${window.location.origin}/account/`, shouldCreateUser: true },
    });
    setState(error ? "error" : "sent");
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <label htmlFor="email" className="mt-6 block font-medium">Email</label>
      <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded border border-neutral-400 px-3 py-2" />
      <button type="button" onClick={send} className="mt-4 rounded bg-neutral-900 px-4 py-2 text-white">Email me a sign-in link</button>
      <p role="status" className="mt-3">{state === "sent" ? "Check your inbox." : state === "error" ? "Could not send the link. Check the address and try again." : ""}</p>
    </>
  );
}
