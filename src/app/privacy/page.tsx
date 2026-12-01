// TEMPLATE. Fill every [bracket] before launch and have it reviewed (not legal advice).
// Covers the DPDP Rules 2025 notice items and GDPR Art. 13 basics.
export default function Privacy() {
  return (
    <article className="space-y-4">
      <h1 className="text-2xl font-semibold">Privacy notice</h1>
      <p>Version 2026-11-26. Data Fiduciary / controller: [Client legal name], [address]. Contact: [privacy email].</p>
      <h2 className="text-xl font-semibold">What we collect and why</h2>
      <ul className="list-disc pl-6">
        <li>Enquiry form: name, email, optional phone, your message. Purpose: to reply to your enquiry. Basis: your consent.</li>
        <li>Account: email and sign-in records. Purpose: to provide the service and keep it secure. Basis: contract / legitimate use.</li>
        <li>Security logs: IP address and timestamps, kept for one year to protect the service and meet legal duties.</li>
      </ul>
      <h2 className="text-xl font-semibold">How long we keep it</h2>
      <p>Enquiries: [12] months after the last contact. Accounts: until you close them, then erased within [30] days, except where the law requires us to keep records.</p>
      <h2 className="text-xl font-semibold">Who processes it for us</h2>
      <p>Supabase (database, region [ap-south-1 Mumbai]), Cloudflare (hosting), [Sentry] (error reports), [Razorpay] (payments). See the sub-processor list at [link].</p>
      <h2 className="text-xl font-semibold">Your rights</h2>
      <p>You can access, correct or erase your data, withdraw consent as easily as you gave it, nominate someone to act for you, and raise a grievance at /account/ or [email]. We reply within [30] days. In India you may complain to the Data Protection Board of India after using our grievance process. In the EU/UK you may complain to your supervisory authority.</p>
      <h2 className="text-xl font-semibold">Cookies</h2>
      <p>We use only strictly necessary storage for sign-in and cookieless analytics, so we do not show a cookie banner. If that changes we will ask first.</p>
      <h2 className="text-xl font-semibold">Children</h2>
      <p>This service is not for people under 18. [If it is: we obtain verifiable consent from a parent or guardian before processing a child&apos;s data.]</p>
    </article>
  );
}
