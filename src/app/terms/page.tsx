// TEMPLATE. Fill every [bracket] before launch and have it reviewed (not legal advice).
export default function Terms() {
  return (
    <article className="space-y-4">
      <h1 className="text-2xl font-semibold">Terms of service</h1>
      <p>These terms are between you and [Client legal name], [address], GSTIN [if registered].</p>
      <h2 className="text-xl font-semibold">The service</h2>
      <p>[What the service does, plan limits, support hours.]</p>
      <h2 className="text-xl font-semibold">Payments</h2>
      <p>Payments are processed by [Razorpay] on its hosted checkout. We never see or store your card details. [Refund policy.]</p>
      <h2 className="text-xl font-semibold">Acceptable use</h2>
      <p>No unlawful content, no attempts to break security, no automated scraping.</p>
      <h2 className="text-xl font-semibold">Liability and law</h2>
      <p>[Liability cap.] Governing law: [India, courts of Chennai]. Contact: [email].</p>
    </article>
  );
}
