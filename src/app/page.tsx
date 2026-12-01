import { EnquiryForm } from "@/components/EnquiryForm";

export default function Home() {
  return (
    <>
      <h1 className="text-3xl font-semibold">Replace this headline with the customer&apos;s own words</h1>
      <p className="mt-3 text-lg">One sentence on the outcome you deliver, for whom, and how fast.</p>
      <section aria-labelledby="enquire" className="mt-8">
        <h2 id="enquire" className="text-xl font-semibold">Get in touch</h2>
        <div className="mt-4"><EnquiryForm /></div>
      </section>
    </>
  );
}
