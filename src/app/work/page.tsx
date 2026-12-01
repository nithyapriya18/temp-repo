import type { Metadata } from "next";
import caseStudies from "@/content/case-studies.json";

export const metadata: Metadata = { title: "Work | Studio NPV", description: "Case studies and free tools built by Studio NPV." };

type Result = { metric: string; before: string; after: string; source: string };
type CaseStudy = {
  slug: string; title: string; client_label: string; industry: string; city: string; problem: string; solution: string;
  stack: string[]; timeline_days: number; results: Result[]; consent: string; date: string;
};

/** Portfolio: reads src/content/case-studies.json, written by the social-content agent and approved by her.
 *  Client names appear only with written consent; otherwise the label is anonymised. */
export default function Work() {
  const items = (caseStudies as CaseStudy[]).filter((c) => c.consent === "written" || c.consent === "anonymised");
  return (
    <>
      <h1 className="text-3xl font-semibold">Work</h1>
      <p className="mt-3 text-lg">Fixed-scope builds, live in days, handed over with code and notes.</p>
      <ul className="mt-8 space-y-8">
        {items.map((c) => (
          <li key={c.slug} id={c.slug}>
            <article aria-labelledby={`cs-${c.slug}`}>
              <h2 id={`cs-${c.slug}`} className="text-xl font-semibold">{c.title}</h2>
              <p className="text-sm text-neutral-600">{c.client_label} · {c.industry} · {c.city}{c.timeline_days ? ` · ${c.timeline_days} days` : ""}</p>
              <p className="mt-2"><strong>Problem:</strong> {c.problem}</p>
              <p><strong>What we built:</strong> {c.solution}</p>
              {c.results.length > 0 && (
                <ul className="mt-2 list-disc pl-6">
                  {c.results.map((r) => <li key={r.metric}>{r.metric}: {r.before} → {r.after}</li>)}
                </ul>
              )}
              <p className="mt-2 text-sm">Stack: {c.stack.join(", ")}</p>
            </article>
          </li>
        ))}
      </ul>
    </>
  );
}
