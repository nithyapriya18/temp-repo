/** Footer CTA on every showcase product. UTM tags let her see which free tool brings enquiries (no tracking cookies). */
export function BuiltByStudioNPV({ tool }: { tool: string }) {
  const href = `https://studionpv.com/?utm_source=${encodeURIComponent(tool)}&utm_medium=showcase&utm_campaign=built-by`;
  return (
    <aside aria-label="Built by Studio NPV" className="mt-12 rounded-lg border border-neutral-300 p-4 text-sm">
      <p><strong>Built by Studio NPV</strong> in a few days, on free tools. Need a booking site, an internal tool or a first version of your SaaS, at a fixed price?</p>
      <a href={href} rel="noopener" className="mt-2 inline-block underline">See what we build →</a>
    </aside>
  );
}
