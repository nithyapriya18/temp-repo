import { describe, expect, it } from "vitest";
import { isServerOnlyKey, readPublicEnv } from "@/lib/env";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role: string) => `${b64({ alg: "HS256" })}.${b64({ role })}.sig`;

describe("public env guard", () => {
  it("flags a service_role JWT", () => expect(isServerOnlyKey(jwt("service_role"))).toBe(true));
  it("flags a new-style secret key", () => expect(isServerOnlyKey("sb_secret_abcdefghijklmnop")).toBe(true));
  it("allows an anon JWT", () => expect(isServerOnlyKey(jwt("anon"))).toBe(false));
  it("allows a publishable key", () => expect(isServerOnlyKey("sb_publishable_abcdefghijklmnop")).toBe(false));
  it("refuses to load a secret key into the browser env", () =>
    expect(() =>
      readPublicEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt("service_role") }),
    ).toThrow());
  it("refuses plain http for remote URLs", () =>
    expect(() =>
      readPublicEnv({ NEXT_PUBLIC_SUPABASE_URL: "http://abc.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abcdefghijklmnop" }),
    ).toThrow());
});
