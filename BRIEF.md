# Roll Call (working name) — living brief

Staff attendance and salary for small Indian businesses (5–50 staff): shops, clinics, restaurants, agencies, small
factories and offices. Started 1 Dec 2026 at Nithya's ask ("I want a new idea built"); she picked it from three.

## Why (evidence, checked 1 Dec 2026)
Source: pipeline/00-signals/raw-2026-12-01.md (Apple App Store public reviews, India), 30 one- and two-star reviews of
PagarBook (Indian staff attendance + salary app), Sep 2025 – Aug 2026. Repeated complaints:
- **Price and lock-in:** "sold it at discount of 73k and now they are asking 83k for yearly subscription" (4 Feb 2026);
  "forcing me to take a premium of ₹15,000 ... If I don't take it, my entire data will be lost" (21 Aug 2026).
- **iPhone broken:** can't add staff, punch buttons disappear, salary structure missing on iOS (Jan–Jun 2026, 6+ reviews).
- **No support after the sale:** "Sirf sales par focus hai" (12 Mar 2026), "zero support" (Aug 2026), 3+ more.
- **Staff privacy:** "track your location all of the time, even you punch out" (16 Dec 2025).
- **Lost history after updates:** "can no longer see my data from the previous months" (4 Aug 2026).
Market check still to do (competitors and prices: PagarBook, eSSL, Zoho People, Keka, OnTheClock, Khatabook staff):
UNVERIFIED until the analyst runs.

## What it promises (only what we can keep)
1. Works the same on iPhone and Android (a web app on the phone; no app store needed to start).
2. Location checked **only at the moment of punching in**, never tracked after.
3. Your data is yours: download everything as Excel/PDF any time, including after you stop paying.
4. One flat yearly price, shown on the website, no "quotation" games. (Price: pricing-agent; not set.)
5. Salary in two taps at month end: days present, leave, late marks, unpaid days, professional tax, payslip PDF.

## Reused from Montessori Management (Studio NPV's own product)
staff-attendance (punch-in with distance + accuracy check, corrections, start-time check), staff-hours, leave,
payroll.service + payslip-pdf, Staff 360. ~3,000 lines. School-only parts (children, parents, vans) are left out.

## Design (Nithya, 1 Dec 2026: "all 4 seem to be different things, I like all 4; for punching, 2 is good")
Design canvas: https://claude.ai/artifact/5UvfnyjyE7ytvNs3ZFVMSe. The app uses each direction where it fits:
staff punch = 2 (big button + distance ring); staff day = 3 (timeline); staff pay = 4 (earned so far + payslips);
owner Today = 3's "not in yet" card (only after the late cut-off) + 1's tap-to-mark register; owner salaries = 4.

## Stage
- 1 Dec: MVP v0.1 built and walked locally (owner + staff, light + dark, 390 px): sign-up, staff with one-time
  passwords, punch with distance check (location read only on tap), late reasons, lunch/out with a confirm,
  owner marks (audited, locked once a payslip is saved), month grid, salaries (unpaid days, paid leave allowance,
  Karnataka PT), payslip PDF, WhatsApp message, Excel export of everything. 17 unit tests on the rules.
- 3 Dec (night build, round 2): advances and loans. Owner gives an advance (amount, monthly repayment, first
  month) or approves/turns down a staff request; the repayment comes off that month's salary (oldest first, never
  below zero take-home), is fixed when the payslip is saved, and closes the advance when fully repaid. Balance and
  schedule shown to both sides; payslip PDF and Excel export include it. Owner: Salaries tab, bottom. Staff: My pay.
  Demo: Ravi Kumar has an active advance; Meena Pillai has a request waiting. `npm test` now also runs an API test
  against its own throwaway Postgres (39 tests).
- 3 Dec (night build, round 5): leaves. Leave types with a yearly paid allowance (Casual 12 = the old setting,
  Sick 6, Unpaid; owner can add, change or switch off types in Settings). Staff ask (type, days, reason) on My pay
  and see what's left per type, with a warning when days will be unpaid; they can take back a waiting request or
  approved leave that hasn't started. Owner (Today tab, bottom) approves or turns down with a note, records leave
  told by phone, sees who's on leave today and coming up, and can cancel leave. Approved leave writes a Leave mark
  per working day; paid days past the type's balance and all unpaid leave come off salary. Locked once that month's
  payslip is saved; every action audited; Excel has a Leave sheet. Demo: Sunita (Casual) and Imran (Unpaid) last
  month, Priya has a Sick request waiting. 72 tests. Re-run `npm run demo -w backend` to get the new demo data.
- 3 Dec (night build, round 6): staff expense claims. Staff add a bill on My pay ("Bills I paid": type, amount,
  date, what for, photo taken on the phone and shrunk before upload; bills up to 90 days old) and can take it back
  while it waits. Owner (Salaries tab, bottom) sees the bill photo and chooses: pay back with salary (added on top of
  take-home in the next month not yet saved, never eaten by advance repayments), "I paid it in cash", or turn down
  with a note. Saving the payslip fixes the claim as Paid; payslip PDF shows "Expense claims paid back", Excel has an
  "Expense claims" sheet and a payslip column, WhatsApp message mentions it. Only real JPEG/PNG/WebP photos are kept.
  Demo: Kiran (approved, on last month's salary), Faisal (waiting, with photo), Arjun (waiting), Sunita (cash),
  Ravi (turned down). 93 tests.
- 3 Dec (night build, round 7): every date/month field must be a real calendar date (no 2026-02-30). 98 tests.
- 3 Dec (night build, round 8): Roll Call billing for the owner (Settings → "Your Roll Call plan"). PLACEHOLDER
  price in one place (`backend/src/lib/billing.ts` PLAN: ₹49 per staff tracked a month, ₹299 minimum, sign-up
  month free; no GST until Studio NPV's GSTIN is set in SELLER). One invoice per finished month (RC-2627-00001,
  numbered by Indian financial year), dated the 1st, due in 15 days; "staff tracked" = any punch or mark that
  month. Invoice PDF becomes the receipt once the owner marks it paid (UPI/bank/cash/cheque, date, reference;
  undo allowed). Owner's GSTIN (checksum checked) and address go on unpaid invoices. Excel has a "Roll Call
  invoices" sheet. Demo: last month's ₹392 invoice waiting. `npm run dev` now runs `prisma generate` too. 113 tests.
- 3 Dec (night build, round 10): holidays per business (Settings → Holidays). A holiday is a paid day off like the
  weekly off: nobody shows absent, it drops out of working days for salary, and leave skips it. "Add Republic Day,
  Independence Day, Gandhi Jayanti" in one tap; festivals are added by hand (their dates move). Today, the month
  grid and staff My day show it. Locked once that month's payslips are saved. Excel "Holidays" sheet. Demo: one
  last month, one coming up. 131 tests.
- 3 Dec (night build, round 13): half days. The owner can mark "Half day" (came for part of the day): paid as half
  a day, so two half days cost the same as one absent day. Staff and owner can pick "Half day" when leave is a single
  working day: it uses 0.5 of the allowance (Casual 12 → 11.5 left), and if only half a day is left, a full leave day
  is half paid. On a half-day leave day staff can still punch in, and coming in after the shift start isn't "late".
  Month grid, staff calendar, salary row ("23.5 days paid"), payslip PDF and Excel all show the 0.5s. Locked once the
  payslip is saved. Demo: Arjun has a half day last month, Meena a half-day Casual leave. 152 tests.
- 3 Dec (night build, round 14): overtime. Settings has "Shift length (hours)" (In to Out, lunch included; default
  9) and "Overtime pay" (record only, which is the default, or 1×, 1.5× or 2× the hourly rate). Overtime starts when someone stays 30 minutes or more past the
  shift, and counts in 15-minute steps. All work on the weekly off or a holiday is overtime. That work no longer counts as an extra working day, and a
  punch on those days is never "late" (no late reason asked). A Half day, Leave or Absent mark has no overtime. Hourly rate = monthly ÷ working
  days ÷ shift hours. Overtime pay is added on top and counts towards the professional tax slab. Month grid: a dot on each overtime day plus an
  OT column. Salary row "OT 3h +₹450". Staff My pay shows overtime this month. Payslip PDF, Excel and WhatsApp include it, and it's fixed
  once the payslip is saved. Demo: 1.5×, Faisal stays late, Kiran worked a Sunday. 170 tests.
- 3 Dec (night build, round 15): owner punch corrections. On Today (any past day), tap a name → "Fix punch times":
  change, add or clear In / Lunch out / Back from lunch / Out, with a reason (required). Times must run in order, can't
  be in the future, and can't be before joining. Late, overtime and salary follow the new times. The staff member's
  own phone time is kept, the audit log says "In 10:30 → 09:30; Out added 20:30 (reason)", staff see "set by owner"
  on My day, and Excel's Punches sheet has Fixed by / Punched on phone at / Why fixed. Locked once that month's
  payslip is saved. Demo: Ravi's Out on one day last month was added by the owner. 183 tests.
- 3 Dec (night build, round 16): shifts. Settings → Shifts: besides the main shift (start + length in "Your shop"),
  the owner adds named shifts (Evening 14:00 for 8h; up to 10; each must end by midnight) and picks each person's
  shift under Staff. Late (shift start + the same grace), overtime (past their own shift length) and the overtime
  hourly rate all follow the person's shift. Today shows each person's own "late after" and only lists someone as
  "not in yet" after their own cut-off; staff My day says "Evening shift starts at 14:00, ends 22:00". Removing a
  shift moves its people back to the main shift. Saved payslips don't change. Audited; Excel has a Shift column on
  Staff and a Shifts sheet. Demo: Imran works the Evening shift (12:00–21:00). 195 tests. Night shifts (past
  midnight) are not supported yet.
- 3 Dec (night build, round 17): PF and ESI switches. Settings → PF and ESI (both off by default). PF takes 12% of
  earned salary (overtime left out) on at most Rs 15,000, so at most Rs 1,800; ESI takes 0.75% of pay including
  overtime for monthly salaries up to Rs 21,000 (rounded up to the rupee). The employer shares (12%, 3.25%) are worked
  out and shown, not taken from pay. The owner can leave one person out from their Staff page. Salary rows, payslip
  PDF, the release audit line and Excel (Staff PF/ESI columns, four Payslips columns) show them; saved payslips keep
  them. Demo: both on, Kiran left out of PF, Priya above the ESI limit. Test Postgres ports moved to 453xx. 210 tests.
- 3 Dec (night build, round 18): allowances. Staff form → "Allowances each month" (up to 6, e.g. Travel ₹1,000).
  Each is paid on top of the salary in the same share as the salary (paid days over working days), counts for PT and
  ESI (also for the Rs 21,000 ESI limit) but not PF. Salary rows, payslip PDF (one line per allowance), release audit,
  staff edit audit, My pay, Excel (Staff and Payslips columns); saved payslips keep each allowance by name. Demo:
  Kiran Travel ₹1,500, Sunita Food ₹800. 225 tests.
- 4 Dec (night build, round 19): daily and hourly pay. Staff form → "Paid by": the month, the day (rate × paid
  working days; weekly off and holidays unpaid; overtime at the day rate over the shift) or the hour (In to Out less
  the punched lunch; overtime at the overtime rate but never below normal; leave unpaid). A rate over ₹10,000 a day or
  ₹2,000 an hour is refused as a likely monthly figure. Salary rows, staff list, My pay, payslip PDF (rate, hours),
  release and staff-edit audit, Excel (Staff "Pay (Rs)" + "Paid by"; Payslips "Paid by", "Rate", "Hours paid");
  saved payslips keep the pay type and rate. Demo now has 10 staff: Lakshmi ₹650 a day, Rohan ₹110 an hour (staff
  logins 9000000002 to 9000000011). 248 tests.
- 4 Dec (night build, round 20): salary register Excel. Salaries → "Salary register for <month> (Excel)": one line
  per person with paid by, rate, days or hours, pay, overtime, a column per allowance, unpaid cut, gross earned, PT,
  PF, ESI, advance, total deductions, claims paid back, net, employer PF/ESI and cost to business; a Total line; a
  status line (figures so far / N of M saved / all saved, final). Matches Salaries to the paisa, and still lists
  someone paid that month who has since been switched off. 260 tests.
- 4 Dec (night build, round 21): payslip breakdown on staff My pay. Each saved payslip has a "Details" button that
  opens its lines (pay, overtime, each allowance, unpaid days, PT, PF, ESI, advance, claims), then Earned, Taken off,
  Bills paid back and Net pay, what the business pays on top (employer PF/ESI), and the PDF. The PDF and the phone
  use the same lines (`lib/breakdown.ts`), so they always match. 269 tests.
- 4 Dec (night build, round 22): demo shop is now the brief's size: 12 staff (staff logins 9000000002 to 9000000013;
  Deepa Hegde, billing; Suresh Babu, security, joined on the 10th of last month so his first salary is part of a month)
  and two months of history. The month before last is saved the way the owner's "Save payslips" saves it (same code,
  `releasePayslips()`), so every staff member has a payslip to open on My pay → Details; Arjun's small advance was repaid
  on it and Imran's auto fare paid back. Last month is left open to try marks, fixes and saving. 274 tests.
- 4 Dec (night build, round 23): owner Reports (Month tab → Reports): four bar charts by month (attendance %, late
  days, overtime, salary cost = the register's cost to business), the running month drawn lighter as "so far"; tap a
  month for its numbers; Show details opens a table by month and one by person; Excel download (By month, By person).
  Covers up to 6 months back to the sign-up month or the first record. 289 tests.
- 4 Dec (night build, round 24): Salaries also lists the saved payslip of anyone paid that month who has since been
  switched off, read-only ("Switched off since, payslip saved", PDF still opens, no Save or WhatsApp), and the header
  says "11 staff + 1 who left". The Salaries total now always equals the salary register and Reports. 290 tests.
- 4 Dec (night build, round 25): manager role. The owner ticks "Manager" on a staff member (Staff → tap the name).
  A manager keeps their own Punch and My pay and gets Team (Today: mark days, fix punch times, leave), Month and
  Bills (expense claims). Never pay, salaries, advances, payslips, reports, billing, settings, shifts, holidays or
  adding staff; the staff list they see has no pay. They can't mark, fix or approve their own days, leave or bills
  (the owner does). Every change is logged with their name. Demo manager: Priya Nair, 9000000005. 298 tests.
- 4 Dec (night build, round 26): staff languages and brand fonts. My pay → Language: English, हिंदी, ಕನ್ನಡ, தமிழ்
  (kept on the phone). Punch, My pay, the payslip sheet and the staff tabs switch; day and month names follow.
  Hindi, Kannada and Tamil are first drafts that NEED A HUMAN CHECK, and the screen says so. Leave, advance and
  claim sections and server messages are still English. A late reason typed in Hindi/Kannada/Tamil is now accepted
  (it used to be refused as too short). Fonts are now Instrument Serif/Sans with Noto Sans for the Indian scripts. 304 tests.
- 4 Dec (night build, round 27): the rest of My pay follows the language too: Leave (balances, Ask for leave sheet,
  the paid/unpaid line, request status), Advances (owed, plan, schedule, Ask sheet) and Bills I paid (categories,
  status, Add a bill sheet). Dates and months read in the chosen language. Owner and manager screens stay English.
  Still English: leave type names the owner chose, and server error messages. A manager no longer sees themselves
  in Record leave, and their Bills footnote is in manager wording. 309 tests.
- 4 Dec (night build, round 28): the server's messages to staff follow the language too: punch refusals (too far,
  location too rough, late without a reason), and leave, advance and bill refusals. Staff routes answer with a code
  and values next to the English text; the app shows that message in Hindi, Kannada or Tamil, with dates as words.
  The phone's own location and "can't reach Roll Call" messages are translated too. Owner screens stay English. 315 tests.
- 4 Dec (night build, round 29): night shifts. A shift (or the main shift) may run past midnight, like Night 22:00
  for 8 hours ("22:00–06:00 next day"). A punch in the early hours goes on the date the shift began, so Out at 06:00
  closes last night's shift; In at 00:30 is late. Hours, overtime and hourly pay count across midnight; the owner's
  punch fix accepts In 22:00, Out 06:00. Punch shows "ends 06:00 next day" and "Night shift from <day>". 321 tests.
- 4 Dec (night build, round 30): staying past midnight on a day shift. Someone who came in at 09:35 and is still at
  work at 01:30 sees "Still at work from Tuesday?" on Punch and taps "Punch out for Tuesday" (until 05:00, from the
  shop). The Out goes on Tuesday, hours and overtime count round midnight, and the owner can fix such a day
  (In 09:00, Out 01:30). Before, that tap became the next day's In. 331 tests.
- 4 Dec (night build, round 31): the owner's Today shows "Still in from <yesterday>" in the early hours: night-shift
  staff on shift ("Night · in at 22:05 · ends 6:00"), a night shift that ended with no Out (until 14:00), and day
  staff who stayed past midnight. Tapping one opens yesterday's sheet to fix the Out. Demo: Suresh (security) works
  Night 22:00–06:00 and forgot to punch out yesterday. 338 tests.
- 4 Dec (night build, round 32): Month lists "Days with no Out" (an In and no Out that the phone can no longer
  close: before yesterday, or yesterday after 05:00 / a night shift's split), oldest first; tap one to add the Out.
  The grid rings those days. Salaries shows "2 days with no Out: overtime not counted" (hourly: "no hours paid")
  and a warning with a link to Month before payslips are saved. 345 tests.
- 4 Dec (night build, round 33): after "Punch out for Tuesday" past midnight, Punch says "Out at 1:30 saved for
  Tuesday" (in Hindi, Kannada and Tamil too) until 05:00 or today's first punch, with "set by owner" if the owner
  moved it. On the owner's Today, someone also on the "Still in" card gets a note on their main row ("on last night's
  shift", "no Out from last night", "still in from yesterday"), so the night watchman's "Not yet" doesn't read as a
  duplicate. 347 tests.
- 4 Dec (night build, round 34): sign in and the first-password screen are in the staff member's language (picker on
  the sign-in screen; owner sign-up stays English). Wrong password, too many tries, short password, "choose your
  password first" and "sign in again" come back from the server with a code and show in Hindi, Kannada or Tamil. If
  the session ends while the app is open (expired, or the owner reset the password), the app goes back to sign-in with
  "You were signed out on this phone" instead of an error on every card. 354 tests.
- 4 Dec (night build, round 35): a day-shift person who forgot yesterday's Out and punches In again before 05:00 now
  moves straight from Today's "Still in" card to Month's "Days with no Out" list. Before, they dropped off both until
  05:00. This also works on the 1st, when yesterday is in last month. The flaky "too many tries" test is fixed
  (it ran past the 5 s limit under load). 357 tests.
- 4 Dec (night build, round 36): staff profiles and papers. The owner's Staff sheet keeps each person's bank account,
  IFSC, emergency contact and address, and their papers (Aadhaar or ID, PAN, bank passbook, photo, offer letter: a
  photo or a PDF, up to 12 each). Staff see their own papers and details on My pay (bank number shown as ••••1234),
  can add a paper and remove what they added. A manager sees none of it. Bank changes are logged with the last 4
  digits only. The Excel export gets the details and a "Staff papers" sheet. Demo: Ravi has an offer letter and a
  passbook photo; Kiran has no bank details yet. 372 tests.
- 4 Dec (night build, round 37): clearing up after someone leaves. Mark as left now records the day and logs it;
  the Staff list says "left 4 Dec 2026 · Still keeping 2 papers, bank details and contact and address". The person's
  sheet offers "Remove papers and details" (two taps), allowed only once they have left: it deletes their papers and
  clears the bank account, IFSC, emergency contact and address. Attendance and payslips stay. Owner only, logged
  without the account number. Excel Staff sheet gets a "Left on" column. 377 tests.
- 4 Dec (night build, round 38): a leaver's last salary. Before, Mark as left took the person off Salaries at once, so
  their last month could never be worked out or saved. Now they stay on Salaries for every month up to the one they
  left in, paid only up to the day they left (monthly, daily and hourly; allowances follow), and the owner can save
  that last payslip straight away ("Save last") instead of waiting for the month to end. The Staff list and the
  leaver's card say "Last salary not saved yet" until it is. Staff asking or cancelling leave in a saved month now
  read "Your payslip for…" instead of their own name (Hindi, Kannada, Tamil too). 385 tests.
- 4 Dec (night build, round 39): the last day at work. Mark as left now opens a "Last day at work" date (today by
  default) with a line saying where pay stops, so an owner who marks someone late still pays them exactly. The day
  can't be after today, before they joined, or inside a month whose payslip is already saved. A leaver's sheet has
  "Change last day" (same checks) to correct it. Both are in the log ("marked as left, last day 12 Nov 2026",
  "last day 12 Nov 2026 → 20 Nov 2026"). 391 tests.
- 4 Dec (night build, round 40): fixed a pay bug. Someone who joined mid-month was paid the whole month, because
  the days before joining dropped out of the month's working days too (demo: Suresh, joined on the 10th, got the
  full ₹13,000). Now it's their days over the whole month's working days. Payslips already saved keep what they paid.
  Leavers now show on the Month grid ("left 20 Nov"), on the day board for their past days, and in Reports for
  the months they worked. Their days after leaving read as Off, not Absent, so their last month can be checked and
  fixed before the last payslip is saved. The demo has a leaver: Anita Joseph (9000000014) left on the 20th of last
  month, her last salary isn't saved, and her ID copy, bank details and contact are still kept. 394 tests.
- One command: `npm run dev` starts the database, syncs the schema, then the API (with `.env`) and the app on :5174.
  Run `npm run demo -w backend` once in a second terminal for the demo shop.
- Run locally: `npm run db` (own Postgres on :54341), `npx prisma db push`, `npm run demo -w backend`
  (owner 9000000001 / demo-pass-123), API `npx tsx --env-file=.env src/server.ts`, app `npx vite --port 5174`.
- Open: product name (English only), price (pricing-agent), domain, GitHub repo + hosting (needs Vercel Pro:
  Hobby is non-commercial; Supabase Mumbai free tier pauses after 7 idle days), professional tax for states other
  than Karnataka, staff-side forgot-password (owner resets today), installable home-screen icon.
