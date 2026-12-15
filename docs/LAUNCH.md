# Launching Junctura: the steps only you can do

The app, the website and the server are built and tested. What is left are accounts and settings on other
companies' websites (Google, Apple, RevenueCat, Meta, Supabase, GitHub), which need you to sign in and
sometimes pay. This guide lists them **in the order to do them**: no step needs something from a later step.

How to read it:
- **Bold** words are the buttons and menu names you tap. Those websites move their menus from time to time;
  if a name is not where this guide says, tell me what you see.
- "Send me" means paste it in our chat. I only ever ask for things that are public. **Secret things never go
  in the chat**; each step says where to paste them instead, and part 8 lists them all.
- Parts 3 to 7 are independent of each other once part 2 is decided. You can do Google first and iPhone
  later, or the other way round.

| Part | What it is | Your time | Waiting |
|---|---|---|---|
| 1 | What is live today, bringing this work live, and two readings by other people | about 1 hour | your friend, and the readers |
| 2 | Store accounts: the company question | reading, then a decision | days to weeks |
| 3 | Google Play | about 1 hour | Google's review |
| 4 | Subscriptions (getting paid), both stores | about 2 hours | none |
| 5 | Automatic WhatsApp reminders | 1 to 2 hours | Meta's approval |
| 6 | iPhone and the App Store | about 2 hours | Apple's review |
| 7 | Your own website address for client links (optional) | 30 minutes | up to a day |
| 8 | Every secret and where it goes | a table to check | |

---

## 1. What is live today

**Live now**
- **The app your friend uses**: the Android app installed from GitHub (**Releases → Junctura.apk**), with
  accounts and sync. It keeps working exactly as before, and every update installs over it.
- **The website**: https://akiki-joseph.github.io/Junctura/ with the privacy policy, the terms, the account
  deletion page, and the page clients open from an exercise link (now in six languages).
- **Everything is free for everyone.** Until a store key is put in the app (part 4), nothing is sold and the
  app limits nobody. The Free plan's limits start only with the app version that carries a store key
  (part 4.5).
- **One thing already goes by the real plan, because the server checks it:** a client's exercise page is
  published only for an account in its 30-day trial or on Pro. An account whose trial is over still sends
  the exercise link, but the link then carries the program inside itself: the client sees the exercises and
  the guided session, and the ticks and pain ratings do not come back to the app. To keep someone fully
  open before you sell, give them Pro by hand (step c below).

**Not live yet**: Google Play (part 3), paying for Pro (part 4), automatic WhatsApp reminders (part 5),
iPhone (part 6).

### Bringing this work live (about 1 hour, then two readings by other people)

**a. Merge.** Open https://github.com/akiki-joseph/Junctura/compare/main...claude/worldwide → **Create pull
request** → **Merge pull request** → **Confirm merge**. About 5 to 8 minutes later a new build is in
**Releases**, and the website updates by itself. Under **Actions**, **Deploy the server functions** runs at
this merge and ends green without doing anything (its note says so): it has nothing to deploy with until
part 4.4 step 4, where you start it by hand.

**b. Update the database.** Do this right after merging.
1. Open https://github.com/akiki-joseph/Junctura/blob/main/supabase/schema.sql and tap the copy button (two
   squares) above the code.
2. Supabase → **SQL Editor** → **+ New query** → paste → **Run**. It should say "Success". The file is written
   to be run again and again safely; it never deletes your users' records.
3. Check that the nightly clean-up is on. The privacy policy promises that the ticks and pain ratings on
   a client's exercise page are kept for 90 days. The file you just ran switches on the database's timer
   and gives it one job that removes older ones every night. In the same SQL Editor run:
   ```sql
   select jobname, schedule from cron.job;
   ```
   The answer must list `junctura-program-cleanup`. If it says instead that `cron.job` does not exist, the
   timer could not be switched on from the file: Supabase → **Database** → **Extensions** → search
   **pg_cron** → switch it on, then do step 2 again and repeat this check.
4. Keep email addresses out of the database's sign-in log (once). Supabase can write a line into the
   database for every sign-in, with the email address in it, and those lines are not removed when someone
   deletes their account. The delete-account page promises that only a scrambled code of the address stays.
   Supabase → **Authentication** → **Audit Logs** (under **Configuration**) → switch **Write audit logs to
   the database** off → **Save**. Then empty what is already there, in the SQL Editor:
   ```sql
   delete from auth.audit_log_entries;
   ```
   Nothing in the app reads that log. Supabase still keeps its own copy outside the database for a few days
   (1 day on its Free plan, 7 on Pro, 28 on Team), which the privacy policy mentions. If the switch is ever
   on again, the database file removes a deleted account's lines by itself.

**c. Your friend keeps Pro for free.** In the same SQL Editor, run this with the email of his account:
```sql
select public.give_pro('HIS-EMAIL@example.com');
```
It answers "Pro given to …, with no end date." (If it answers "No account uses the email …", that is not the
email he signed up with.) Pro given this way is marked as a gift: nothing the stores send can change or end
it. To give Pro until a date instead: `select public.give_pro('SOMEONE@example.com', '2027-12-31');`

**d. Try the new build on a spare phone first**, with an account of your own and **Settings** → **Sample
data** → **Load sample data**. Check these before your friend updates:
1. The app opens and syncs. Sign out and sign in again.
2. **Settings → Privacy & look → Set PIN**, close the app, reopen it, unlock.
3. Open a client → **Home exercises** → add a stretch: it starts at 3 × 30 s, and tapping the dose opens the
   number steppers. Send the program to yourself and open the link: the page shows the same dose.
4. On a done session tap **Invoice**: a preview opens first. Tap **Save and share PDF** and send it to
   yourself on WhatsApp and by email: it must arrive as a PDF file that opens and prints on one sheet. The
   client's file and **Money** then show it under **Invoices**.
5. Client's file → **Details** → **Export record** → **PDF to read or print**: share it the same way.
6. **Settings** → **Phone calendar** → **Import from phone calendar**: the first time, a sheet named
   **Junctura and your phone's calendar** explains what is read and written; Android asks for the permission
   only after **Continue**.
7. Press the phone's Back button with a sheet open (it closes), on **Clients** (it goes back) and on
   **Today** (the app goes to the background like any other app).

Sharing a PDF and the Back button could only be rehearsed with a stand-in on my side, so these are the two to
look at with care.

**e. Update your friend's phone together with him.** He stays on the directly installed app (**Releases** →
**Junctura.apk**), now and after the stores open; he never needs the Google Play version, and the two cannot
be on one phone (part 3 step 5).

Before he updates, three things:
- **A backup.** He taps **Settings** → **Backup** → **Back up now** and keeps the file: nothing should go
  wrong, and this makes sure.
- **Every phone and tablet signed in to his account is updated the same day.** Ask him whether the app is
  on a second device (an old phone, a tablet at the clinic). A copy left on the old version keeps working
  on the same account and still does three things the new one stopped doing: it can change a note he has
  signed, it sends reminders with no text once he chooses the standard wording on the new version, and it
  rewrites the practice's time zone from that device at every sync. A device that cannot be updated that
  day is signed out (**Settings** → **Sign out**, while it is online so nothing unsent is lost) until it is.
- **Look at his reminder switch.** **Settings** → **Client reminders**: is **Junctura sends them on
  WhatsApp** ticked? Write the answer down. That switch was shown too early: nothing on our side sends
  WhatsApp reminders until part 5 is done, and while it was ticked his phone sent none of its own either.
  The new version hides the switch until part 5 is done. If it was not ticked, his reminders go on exactly
  as before. If it was ticked, the new version asks him what to do (point 2 after the update), and his
  phone sends nothing by itself until he has answered: sit with him for that answer before the next
  session is due a reminder.

After the update, look at his app with him:
1. **Today** shows one notice, **Is your practice in Lebanon?** He taps **Yes, Lebanon** and it is gone for
   good. Nothing he saved changes.
2. Only if **Junctura sends them on WhatsApp** was ticked before the update: **Today** (and **Settings** →
   **Client reminders**) shows **Automatic WhatsApp reminders are not available yet**, with two buttons.
   **This phone sends them** brings back his own SMS reminders, at the time he had set (the evening before
   if none was set); the phone then asks for the SMS permission if it does not have it. (On a phone set to
   the WhatsApp notification instead of SMS, that button reads **This phone reminds me**.) **No automatic
   reminders** leaves them off; the reminders to send are then listed on **Today**, one tap each. Either
   answer switches the WhatsApp switch off in his account, and the notice is gone. He can change his
   choice any time under **Settings** → **Client reminders**.
3. Open a client → **Edit**: under the phone number it says **WhatsApp: +961 …** with the right number.
4. Amounts still show with `$` (except the short figures inside the days of the month calendar, see below),
   dates read as before, and his reminder wording, prices and clinics are as he left them.
5. His old treatment notes look as before. **Add note** opens with one text box, as before (the four SOAP
   boxes are the start only for new users; he can switch under **Settings** → **Treatment notes** → **Layout
   of a new note**).
6. **Today** looks as before: the new card **Notes to write** is off for him after the update. If he wants
   it: **Settings** → **Treatment notes** → tick **Show done sessions without a note on Today**. It then
   lists, under the day's sessions, done sessions of the last 7 days without a note; **Hide** on the card
   switches it off again.
7. A client's **Consent signed** button shows the consent he already has, with its date.
8. Under **Outcome measures**, tapping a row opens the list of readings, each with a pencil and a bin.

**What to tell him, because he will see it:**
- *First sync.* It removes sessions, notes and measurements that belonged to clients he deleted long ago
  (leftovers). If that is more than 20 records and a quarter of the account, the app stops and asks first.
- *Signing a note.* **Save and sign** locks a note for good: after that it can only get an addendum or be
  marked **Entered in error** (it stays, struck through). **Save** alone keeps it changeable. Signing needs
  his name in Settings. The lock is kept by the app, so every phone he uses must run this version (the
  second point before the update, above). Until every phone on his account runs this version, an older
  copy can still change or delete a signed note: a change shows as "changed after signing" on the new
  version, a deletion removes the note everywhere. The new version protects what it can: when an older copy
  uploads a note without its signature, the updated phone keeps the signed one and puts it back.
- *Invoices.* They are PDF files now, and they are kept. An invoice takes its number when he taps **Save
  and share PDF** and keeps it, with its amounts, even if a price changes later. A wrong invoice is not
  deleted: **Mark void** keeps it in the list and its number is not used again. Invoices made before this
  update were never stored, so the list starts empty; numbering continues from **Next invoice number** in
  Settings. Deleting a client leaves that client's invoices in **Money** → **Invoices**; **Remove the name**
  on one takes the name, phone and address off it.
- *Three money numbers can change.* A package he sold with "Paid now" unticked, and never marked paid, now
  shows under **Owed to you** and its sessions no longer count as collected (one tap on **Paid** puts it
  right if the money did come in). Editing an old session keeps the clinic share it was booked with.
  Sessions of a clinic's own clients no longer offer an invoice.
- *Exercises.* "Needs supervision" now reads **Teach in clinic first**; the first time he adds one to a home
  program the app asks. His existing programs keep their dose as he wrote it; **Set with numbers** turns one
  into steppers.
- *Measures.* His readings are unchanged. An "Other" measure is read as higher-is-better until he opens it
  and ticks **Lower is better**.
- *Notifications.* The app no longer asks for them at start. If they are off and reminders are on, **Today**
  shows one notice with **Allow** and **Not now**. His SMS reminders go on as before, unless **Junctura
  sends them on WhatsApp** was ticked: then they start again only once he taps **This phone sends them**
  (point 2 after the update, above).
- *Month calendar.* A day in the month view now shows a short bare number (116, 1.3k) without the `$`, so
  no amount is cut off on a small screen; the month's total under the grid carries the currency.
- *Plan of care.* A plan he has discharged counts the sessions done up to the discharge day. Sessions he did
  with that client afterwards are no longer added to the closed plan.
- *Receipts.* On a done and paid session, **Send receipt** sends the text on WhatsApp; **Receipt** or
  **Invoice** makes the PDF.
- *Two built-in messages changed wording:* the waitlist offer now says "an appointment just opened", and
  the check-in no longer says "your physiotherapist" when no name is set. He sees each message in WhatsApp
  before sending it.

**f. Two things I need from you, to finish the privacy policy.** They are not secret; send me both:
- **Where the database is.** Supabase → **Project Settings** (the cog) → **General** → **Region**. The policy
  should name it. For a worldwide launch a European region is the easiest to explain to European users; if
  yours is elsewhere, tell me and we decide together whether to move it before real users arrive.
- **Which company sends the account emails.** Supabase → **Authentication** → **Emails** → **SMTP Settings**:
  the "Host" line (or "not enabled", which means Supabase sends them itself).

**g. Have a lawyer read the three website pages once** (privacy, terms, delete account) before the stores open.
They are written carefully, but I am not a lawyer. Questions worth asking: the company question in part 2;
whether you need a representative in the EU or the UK once you have users there; how long clinical records
and invoices must be kept where you sell (the app lets a user delete a client's notes, and keeps invoices
until the user removes the name or erases everything); and what a "Business Associate Agreement" would take
if you want US clinics (until then, the pages tell US practices covered by HIPAA not to store patient data,
and I suggest leaving the United States out of the countries in parts 3 and 6).

**h. Ask the physiotherapist to review the clinical content, before the stores open.** The app now carries
numbers and marks that are clinical decisions. I chose them from commonly cited figures; they are his call,
and anything he wants different is a small change for me. Give him this list.
1. **"Meaningful change" thresholds** for outcome measures (the app says "meaningful" only past these; each
   shows its source when a measure is opened): pain 2 points · range of motion 5° · strength 1 grade ·
   PSFS 3 points for one activity, 2 for the average · Timed Up and Go 3 s · 30-second chair stand 2 stands ·
   five times sit to stand 2.3 s · 6-minute walk 30 m · 10-metre walk speed 0.1 m/s · grip 5 kg ·
   Roland-Morris: an improvement from 30% of the first score, at least 2 and at most 5 points, a worsening
   from 5 points · Oswestry 10 points · Neck Disability Index 5 points · QuickDASH 8 points · KOOS 8 points ·
   global rating of change 2 points. Single-leg stance has none. Two of these deserve his own view: the
   Roland-Morris lower limit of 2 points (it keeps one tick more or less from being called meaningful on a
   low first score, and no paper gives it), and QuickDASH, where published figures run from 8 to 16 points
   and some use 11: is 8 right?
2. **The dose a new exercise starts with** (the therapist changes it per client): stretches and balance
   positions 3 × 30 s · isometric and muscle-setting exercises 10 × 5 s hold · planks and wall sits
   3 × 20 s · prone lying and knee-straightening positions 2 min · gait practice 2 min · breathing 3 min ·
   walking 5 min · cycling and jogging 10 min · everything else 3 × 12. Nine exercises were given their own
   start after a review, please confirm them: 732 gentle jaw stretch with fingers 3 × 30 s · 721 relaxed jaw
   rest position 3 min · 470 supported pelvic floor relaxation 3 min · 479 pelvic floor relaxation in
   supported butterfly 3 min · 480 pelvic floor release in supported child pose 3 min · 740 jaw hold with
   tongue up 10 × 5 s hold · 472 pelvic floor sustained contraction 10 × 5 s hold · 79 suitcase carry
   3 × 30 s · 635 farmer carry 3 × 30 s. Four hops were left at 3 × 12 on purpose, for him to say: 443
   squat jump and hold, 445 forward hop and hold, 446 lateral hop and hold, 447 diagonal hop and hold. A
   change here only affects exercises added from now on; programs already made keep their dose.
3. **The exercises marked "Teach in clinic first"** (124 of the 800; the app asks before one becomes
   homework). Open **Clients** → **Exercise library** and look for the mark. The ones marked most recently
   deserve a second look: 762 and 763 (pelvic floor); 564, 567, 570 and 575 (hip replacement: the wording
   depends on the surgeon's limits); 581, 584 to 586 and 588 to 591 (early shoulder repair).
4. **The pain alarm.** A client who rates their pain 7 out of 10 or more on an exercise page is put first
   under **Reach out** on Today for 3 days, until **Seen** is tapped. Is 7 the right line?
5. **The consent wording** new users start with (**Settings** → **Invoices, letters and consent** → **Consent
   text clients sign**). It is a starting point each user adapts to the rules where they practise.

The questionnaires (Oswestry, Neck Disability Index, QuickDASH, KOOS, Roland-Morris) are score-only on
purpose: the app holds none of their questions, because most need a licence. The diagnosis code is typed by
hand for the same reason (the ICD list needs a licence inside paid software).

**i. Have each language read by a native speaker, before you advertise that language.** I wrote the
translations; no native-speaking therapist has read them. English needs nothing. For Arabic, French,
Spanish, German and Portuguese there are three things to read, and a fourth only if you do part 5:
1. *The messages therapists send to clients* (reminder, receipt, birthday, check-in, exercise link, waitlist
   offer). Tell me **"make the message sheet for French"** (or another language) and I put every sentence of
   that language on one page for the reader. In the app the language is chosen under **Settings** → **Client
   reminders** → **Language of messages to clients**.
2. *The client exercise page.* It is written in the language chosen in the app (the same setting as in 1),
   not in the language of the phone that opens it. Choose the language there, send yourself an exercise
   program and open the link: the reader goes through the page, starts a guided session and rates the pain.
   Exercise names and cues stay in English for now. (Links your friend sent before this update stay in
   English, as they were.)
3. *The invoice and the receipt.* They are written in the same language (headings such as INVOICE,
   BILLED TO, DESCRIPTION, AMOUNT, PAID, the payment words and the footer). With that language chosen, make
   an invoice and a receipt for a sample client (**Invoice** on an unpaid done session, **Receipt** on a paid
   one, then **Save and share PDF**) and send both PDFs to the reader. An invoice keeps the language it was
   made in.
4. *The automatic WhatsApp reminder* in that language (the table in part 5 step 4), before you submit it to
   Meta.

Until a language has been read, leave it out of the store descriptions (part 3 step 7 and part 6 step 8).
Users can still pick it in the app.

---

## 2. Store accounts: the company question

Read this before paying either store.

**What the stores expect.** Junctura holds patient records: names, diagnoses, treatment notes, signatures.
- **Google** says an **organization** developer account is *required* for health apps, including medical apps
  and apps that hold health records for professionals. An organization account needs a **D-U-N-S number**
  (a free 9-digit business ID from the company Dun & Bradstreet), and only a registered legal entity can have
  one.
- **Apple** says apps in healthcare, or that need sensitive personal information, "should be submitted by a
  legal entity that provides the services, and not by an individual developer". Apple's organization
  enrolment also needs a D-U-N-S number and a registered legal entity. A one-person business that is not a
  registered company counts as an individual for Apple.

**What that means if you have no company.** You can open both accounts as an individual today, and Apple may
well accept it. But Google can stop the app at review with "organization account required", and Apple can
reject it for the same reason. Nobody can promise which way a reviewer goes; I would not build the launch on
it. An organisation account also has two real advantages: the store shows a company name instead of your
personal name, and Google's rule of "12 testers for 14 days before going public" applies only to personal
accounts.

**The practical paths**

- **Path A: register a company.** A limited company in your country (in Lebanon that is usually an SARL; ask
  an accountant or lawyer which form suits you and what it costs to keep). Then ask for its D-U-N-S number:
  https://developer.apple.com/enroll/duns-lookup/ (Apple's form; free; the same number works for Google).
  It takes from a few days to a few weeks. Never pay anyone for a D-U-N-S number: it is free.
- **Path B: publish under a company that already exists** and agrees to it: for example the clinic's company.
  Know what it means: that company's name is shown as the seller in both stores, the stores pay the
  subscription money into its bank account, it signs the stores' agreements, and it is the company named in
  the privacy policy as responsible for the data. Put your arrangement with it in writing.
- **Path C: start now as an individual, and switch when the company exists.** This loses no time:
  - *Apple*: enrol as an individual ($99 a year), do all of part 6 up to TestFlight, and use the app on your
    own iPhone and your testers'. Testing through TestFlight with your own team needs no review. When the
    company exists, Apple Support converts the membership to an organisation (they ask for the D-U-N-S
    number); the app stays where it is.
  - *Google*: open a personal account ($25 once) and start the closed test of part 3. Be ready for Google to
    ask for an organisation account when it reviews the health declaration. If it does, or when the company
    exists, either change the account to an organisation account (Play Console shows this under **Settings** →
    **Developer account** → **Account details**; if it is not offered there, Google's support does it) or
    open an organisation account and ask Google to transfer the app to it. Either way the app and its
    package name `com.junctura.app` are kept.

**My recommendation:** start the company and the D-U-N-S number now (Path A or B), and meanwhile follow
Path C so the testing time is not wasted. Whichever path: when the company exists, **send me its exact
legal name and address** (they are public). I put them on the privacy policy and terms, which until then say
that Junctura is run by its developer and give the contact email.

---

## 3. Google Play

1. **Developer account.** https://play.google.com/console → **Get started**. Choose the account type you
   decided in part 2 ($25, once). Google checks your identity (and the company's, for an organisation); this
   can take a few days. For an organisation it also asks for the D-U-N-S number and a website: give
   `https://akiki-joseph.github.io/Junctura/` (or your own address from part 7).
2. **Create the app.** **All apps** → **Create app** → name **Junctura**, default language **English**,
   **App**, **Free** (the app is free to install; Pro is a subscription inside it) → tick the declarations →
   **Create app**.
3. **Upload key.** The Google Play version is signed with an "upload key". Tell me **"make the upload key"**.
   I create it and give you two values to paste into GitHub → the Junctura repository → **Settings** →
   **Secrets and variables** → **Actions** → **New repository secret**: `UPLOAD_KEYSTORE_BASE64` and
   `UPLOAD_KEYSTORE_PASSWORD`. Keep a copy of both somewhere safe (a password manager).
4. **The app file.** After that, every build makes `Junctura-play-aab-signed`: GitHub → **Actions** → the
   newest **Build Junctura APK** run → **Artifacts**. Download it and unzip it: inside is `Junctura.aab`.
5. **First upload: internal testing.** Play Console → **Testing** → **Internal testing** → **Create new
   release** → upload `Junctura.aab` → **Next** → **Save and publish**. Under **Testers**, make a list with
   your own Gmail address and open the link Google shows to install the app from Google Play. Accept
   **Play App Signing** when Google offers it. (This first upload is also what lets you create the
   subscription in part 4.)

   **Before you install it: the Google Play version and the directly installed version cannot be on the
   same phone.** To Android they are the same app signed with two different keys, so it refuses the second
   one: "App not installed", or "Can't install" in Google Play. Use a phone that has no Junctura on it. If
   the phone already holds the direct app (the one from **Releases**), do this first, in this order:
   1. Open the direct app while online → **Settings** → **Account** → **Sync now**, and wait until the line
      above the button says "Last synced just now".
   2. **Settings** → **Backup** → **Back up now**, and keep the file somewhere outside the app (email it to
      yourself).
   3. Only then remove the app, install Junctura from Google Play and sign in: the account's records come
      back.

   Removing the app deletes everything on that phone that is not in an account or in a backup file: changes
   that had not synced yet, and a whole practice if the app was used without an account. Your friend never
   has to do any of this: he stays on the directly installed app, which keeps updating over itself.
6. **App content** (left menu → **Policy and programs** → **App content**). Answer like this:
   - **Privacy policy:** `https://akiki-joseph.github.io/Junctura/privacy.html`
   - **App access:** *All or some functionality is restricted* → **Add instructions** → the email and password
     of the **review account** (see the box below) → in the notes: `Sign in with this account. It holds sample
     data only. Pro is under Settings → Account.`
   - **Ads:** No.
   - **Content rating:** start the questionnaire, category **Utility, Productivity, Communication or Other**;
     answer No to violence, sexuality, gambling and the rest.
   - **Target audience:** 18 and over.
   - **Data safety:** use the table below.
   - **Health apps:** tick **Medical**, and inside it the lines closest to *physical therapy and
     rehabilitation* and *healthcare services and management*. It is a tool for professionals; it is **not**
     a regulated medical device and gives no medical advice. Google wants a health app to explain a
     sensitive permission inside the app before the phone asks. Junctura does this for the calendar: the
     sheet **Junctura and your phone's calendar**, shown before the permission prompt, with **Continue** and
     **Cancel**. If Google asks for proof, send a screenshot of that sheet (**Settings** → **Phone calendar** →
     **Import from phone calendar**, on a phone that has not seen it yet).
   - **Financial features:** none. **Government app:** no. **News app:** no.
   - **Account deletion** (inside Data safety): `https://akiki-joseph.github.io/Junctura/delete-account.html`
7. **Store listing** (**Grow users** → **Store presence** → **Main store listing**): category **Medical**; the
   icon is `icons/play-store-512.png` from the repository (open it on GitHub → **Download**). Ask me for the
   short description, the full description and the screenshots; I write and make them. The description
   names only the languages a native speaker has read (part 1i).
8. **Countries** (**Production** → **Countries / regions**): choose them on purpose. I suggest starting without
   the United States (see part 1g).
9. **Closed test, only if your account is a personal one.** **Testing** → **Closed testing** → **Create
   track** → upload the same `Junctura.aab` → add at least **12 testers** (their Gmail addresses) who keep it
   installed for **14 days**. Then **Dashboard** shows **Apply for production**. An organisation account skips
   this: after your own testing, go straight to step 10.
10. **Go public.** **Production** → **Create new release** → upload the newest `Junctura.aab` → **Send for
    review**. Do this only after part 4 is finished and tested, so the app can sell from its first day, and
    after the physiotherapist's review of the clinical content (part 1h).

**The review account (used again for Apple in part 6).** Reviewers cannot confirm an email, so make one that
is already confirmed: Supabase → **Authentication** → **Users** → **Add user** → **Create new user** → an email
you own (for example a spare Gmail) and a password → tick **Auto Confirm User** → **Create user**. Then sign in
to the app with it once and tap **Settings** → **Sample data** → **Load sample data**, so the reviewer sees a full practice with
made-up clients. Never put real patients in this account.

**Data safety answers** (they match the privacy policy; if one changes, both must change). The two rows
about the subscription service follow what RevenueCat tells every app that uses it to answer
(https://www.revenuecat.com/docs/platform-resources/google-platform-resources/google-plays-data-safety);
Google compares the form with the code inside the app.

| Question | Answer |
|---|---|
| Does the app collect or share user data? | Yes, collects |
| Is all data encrypted in transit? | Yes |
| Can users ask for their data to be deleted? | Yes, with the account deletion address above |
| Is data shared with other companies? | No. (The companies in the privacy policy only process it for Junctura, which Google does not count as sharing.) |
| **Personal info** → Name, Email address, User IDs | Collected · required · for *App functionality* and *Account management* |
| **Personal info** → Address, Phone number | Collected · optional · for *App functionality* (the clients' details the professional enters; also the phone or email of a referring doctor and the name of a parent or guardian who signs a consent, which Name, Email address and Phone number cover) |
| **Health and fitness** → Health info | Collected · optional · *App functionality* (entered by the professional about their clients) |
| **Financial info** → Purchase history | Collected · **required** · *App functionality* and *Analytics* (the Pro subscription; the subscription service, RevenueCat, is asked at every start of the Play version and shows us totals of subscriptions, which Google counts as analytics) |
| **Financial info** → Other financial info | Collected · optional · *App functionality* (payments, invoices and expenses the professional records) |
| **App activity** → Other user-generated content | Collected · optional · *App functionality* (notes, signatures, exercise programs) |
| **Calendar** → Calendar events | Collected · optional · *App functionality* (only the events the user picks in "Import from phone calendar" become sessions in their account; the others are read on the phone and not kept) |
| **Location** → Approximate location | Collected · **required** · *App functionality* (the subscription service works out the country from the internet address of the request; the app never asks the phone for its location). Do not tick *Precise location*. |
| Contacts, Photos and videos, Audio, Files and docs, Messages, Web browsing, Device IDs | Not collected. ("Contacts" means the phone's address book, which the app never reads. The PDFs and spreadsheets are made on the phone and are not uploaded.) |
| For every collected type: "processed ephemerally"? | No |

The version people see on Google Play and the App Store is the `"version"` line in `package.json`, now
**1.0.0**. Tell me "make it 1.1.0" when a release deserves a new number; the build number goes up by itself.
On Google Play the number is yours to choose. On iPhone it is not: **After Apple approves a version, the next
build must carry a higher version number.** Tell me "make it 1.0.1" before the next merge, or the iPhone
upload is refused (the run **sign and send to TestFlight** turns red and says so; nothing else is affected).

---

## 4. Subscriptions: getting paid (both stores)

Do the steps in this order. The rule that matters: **the server must be ready before a store key goes into
the app**, because the day a key is in the app, the Free plan's limits start for accounts whose trial is over.

**The plans**

| Plan | What it includes | Price |
|---|---|---|
| Free trial | Everything, 30 days, once per email address (up to 20 automatic WhatsApp reminders) | free |
| Free | Calendar, sessions, payments, notes, one-tap WhatsApp reminders, up to 20 clients | free |
| **Junctura Pro** | Unlimited clients, automatic WhatsApp reminders, client exercise pages, invoices, receipts and letters | **$14.99 a month** or **$119.99 a year** |

**Local prices.** Each store lists every country when you set a price and proposes a converted amount. Keep
those, and lower the countries where you want Junctura to be affordable: Lebanon **$9.99 / $79.99**, and any
other you choose. The website says "from $14.99 / month, local pricing in some countries".

### 4.1 Google Play: the product
Needs part 3 up to step 5 (a first upload) and a **payments profile** (Play Console asks for it the first
time you open **Monetize**: your or the company's bank details).
1. Play Console → your app → **Monetize** → **Products** → **Subscriptions** → **Create subscription**:
   Product ID `junctura_pro`, name `Junctura Pro`.
2. Add two **base plans**: ID `monthly` (auto-renewing, 1 month, $14.99) and ID `yearly` (auto-renewing,
   1 year, $119.99). Set the local prices. **Activate** both.

### 4.2 App Store: the products
Needs part 6 up to step 3 (the app exists in App Store Connect).
1. App Store Connect → **Business**: accept the **Paid Apps** agreement and fill in the bank and tax details.
   Apple sells nothing until this says "Active".
2. Your app → **Monetization** → **Subscriptions** → **Create** a subscription group named `Junctura Pro`
   (one group, so a customer can never hold both at once).
3. In the group, create two subscriptions: Product ID `junctura_pro_monthly` (1 month, $14.99) and
   `junctura_pro_yearly` (1 year, $119.99). For each: set the price and the local prices, add a display name
   (`Junctura Pro (monthly)` / `Junctura Pro (yearly)`) and a description (`Unlimited clients, automatic
   reminders, client exercise pages, invoices and letters.`), and the review screenshot (ask me for it: a
   picture of the paywall).

### 4.3 RevenueCat: one project, both apps
RevenueCat is the service that tells the app and the server who has paid. Free until you earn $2,500 a month.
1. https://app.revenuecat.com → **Create new project** → name `Junctura`.
2. **Apps & providers** → **Add app** → **Google Play** → package `com.junctura.app` → follow RevenueCat's own
   guide to connect Google Play ("service account credentials"; it takes about 15 minutes and Google can need
   up to a day before the connection works). On the same page, connect **Google developer notifications**
   when RevenueCat offers it: that is how a cancellation or refund reaches Junctura quickly.
3. **Add app** → **App Store** → bundle ID `com.junctura.app`. RevenueCat asks for an **In-App Purchase key**:
   App Store Connect → **Users and Access** → **Integrations** → **In-App Purchase** → **+** → **Generate** →
   download it and upload it to RevenueCat with its Key ID and your Issuer ID. Then copy the **Apple Server
   Notification URL** RevenueCat shows into App Store Connect → your app → **App Information** → **App Store
   Server Notifications** → **Production Server URL** and **Sandbox Server URL**.
4. **Product catalog** → **Entitlements** → **New** → identifier exactly `pro`, in small letters. The app and
   the server both look for this name; with any other name a paid account is not recognised.
5. **Products** → **New** → import the Google Play base plans (`junctura_pro:monthly`, `junctura_pro:yearly`)
   and the two App Store products. Attach all four to the entitlement `pro`.
6. **Offerings** → the `default` offering (RevenueCat marks it **Current**; the app reads the current one) →
   package **Monthly**: the two monthly products; package **Annual**: the two yearly products. The app shows
   only these two packages: a product put in any other package (Weekly, Lifetime, a custom one of another
   length) never appears on the paywall, and with neither package the paywall has nothing to sell.

### 4.4 The server (before any key goes into the app)
1. **Webhook password.** Make up a long password (a password manager can generate one). RevenueCat →
   **Integrations** → **Webhooks** → **Add new configuration** → URL
   `https://rgodkxfkucymoqqatldc.supabase.co/functions/v1/revenuecat-webhook` → **Authorization header
   value**: the password → events for **both** production and sandbox → **Save**.
   Supabase → **Edge Functions** → **Secrets** → **Add new secret**: name `REVENUECAT_WEBHOOK_AUTH`, value the
   same password.
2. **Secret key**, so the server can ask RevenueCat directly whether an account has paid (this makes a
   purchase show up within seconds and keeps the plan right if a store message arrives late or twice):
   RevenueCat → **API keys** → **Secret API keys** → **New** → copy it (it starts with `sk_`). Supabase →
   **Edge Functions** → **Secrets** → name `REVENUECAT_API_KEY`. Paste it only there; send it to nobody.
3. **While testing only:** Supabase → **Edge Functions** → **Secrets** → name `REVENUECAT_SANDBOX`, value
   `allow`. Test purchases are ignored without it.
4. **Put the functions on Supabase.** The first time: Supabase → your avatar → **Account preferences** →
   **Access Tokens** → **Generate new token** → copy it. GitHub → **Settings** → **Secrets and variables** →
   **Actions** → **New repository secret** → name `SUPABASE_ACCESS_TOKEN`. Then GitHub → **Actions** →
   **Deploy the server functions** → **Run workflow**. (Later changes go up by themselves when you merge.
   Before this secret exists a merge deploys nothing and the run stays green; started by hand without the
   secret, it turns red and says the secret is missing.)
   The database must be up to date first (part 1b).
5. **Check it answers.** RevenueCat → the webhook → **Send test event**: it should show a green "200", which
   means the password matches **and** the function reached the database the way a real purchase will. A red
   "401" means the two passwords differ. A red "500" means the password is right but the database did not
   answer as it should: do part 1b again (the database file), then send the test event again; if it stays
   red, tell me the message RevenueCat shows under the response.

### 4.5 The two public keys
RevenueCat → **API keys** → **Public app-specific API keys**. **Send me both**; they are public and safe to send:
- the **Google Play** key, which starts with `goog_`;
- the **App Store** key, which starts with `appl_`.

I put them in the app (`www/config.js`: `revenuecatKey` and `revenuecatKeyIos`), you merge, and the next build
can sell. Know what changes with that build:
- In the **Google Play** and **iPhone** versions the paywall sells Pro at the store's own prices.
- **The Free plan's limits start with the app version that carries the key**, for accounts whose 30-day
  trial is over: 20 clients, and no new invoices, letters or exercise links. Until that version, and in
  copies people have not updated yet, the app stays open (the server already keeps exercise pages and
  automatic reminders for the trial and Pro: part 1). Nothing is ever taken away: clients, records and
  saved invoices stay and can be opened and exported.
- The **directly installed Android app** (your friend's) cannot sell. From the version with the Google key,
  it applies the same limits to accounts whose trial is over and tells them Pro is sold in the Google Play
  version. Your friend is not affected: Pro given by hand (part 1c) has no end, so run part 1c before this.
  He stays on the directly installed app; he never needs the Google Play version.
- A key for one store changes nothing on the other kind of phone: the iPhone app sells, and limits, only
  with the `appl_` key.
- The paywall lists automatic WhatsApp reminders only once part 5 is done (`autoRemindLive`).

### 4.6 Test purchases (do all of this before opening to the public)
**Google Play.** Play Console → **Settings** → **License testing** → add your Gmail address (purchases are then
free and renew every few minutes). Install the app from your internal test link with the new build, on a
phone that does not hold the directly installed app (part 3 step 5 says why, and what to do first if it does).
**iPhone.** Install the new build from TestFlight (part 6); purchases made in a TestFlight build are free
test purchases and renew once a day, whatever their length.

On each phone, with an account whose trial is over (or a fresh one: the trial shows a **See Pro** button):
1. **Settings → Account → See Pro** (or **Upgrade**): the paywall shows the store's own prices and a "Save"
   badge on the yearly plan.
2. Buy the monthly plan. Within seconds **Settings → Account** says **Junctura Pro** with "Renews on …".
3. Supabase → **Table Editor** → **profiles** → your row: `plan` = `pro`, `pro_source` = `store`, `store` =
   `play` or `app_store`.
4. Supabase → **Edge Functions** → **sync-plan** → **Invocations**: the newest lines, from the moment you
   bought, show `200`. This is the app's own "check my subscription now", its safety net when a store's
   message is late or lost, and steps 2 and 3 pass without it. If the lines show `401`, or there are none,
   stop and tell me before going further.
5. **Manage subscription** opens the store's subscriptions page.
6. Close the app completely and reopen it: still Pro.
7. Sign in with the same account on the other kind of phone: Pro is there too, and it says the subscription
   is managed on the device where you subscribed.
8. Cancel in the store and wait for the test period to end: a few minutes on Android, up to a day on iPhone
   (look again the next day). The account goes back to Free, and your clients and notes are all still there.
9. On a phone where the app was reinstalled: paywall → **Restore purchases** brings Pro back.

Tell me anything that differs. These steps could only be rehearsed with a stand-in store on my side.

### 4.7 Before the public can buy
**Delete the `REVENUECAT_SANDBOX` secret** (Supabase → Edge Functions → Secrets). With it left on, anyone with a
test account could get Pro without paying.

---

## 5. Automatic WhatsApp reminders

These come from **Junctura's own WhatsApp number**, with the therapist's name and number inside the message,
so they work from every version of the app, even with the phone off. Meta charges for each reminder by the
client's country (about $0.009 to a Lebanese number; other countries cost more or less: see "WhatsApp
Business Platform pricing" on Meta's site), billed to your Meta account. Needs part 4.4 step 4 (the
functions are on Supabase).

**Before you switch this on: your friend's phone must run the new version (part 1e).** Reminders are timed
by the account's time zone. The old copy of the app rewrites that time zone from the phone at every sync;
the new one sets it once and changes it only when the user says so. An account with an old copy still
signed in somewhere can have its reminders move by hours when that phone travels. The same goes for any
other phone signed in to his account.

1. **A phone number for Junctura** that is **not** already on WhatsApp (a new SIM is easiest). Meta also gives
   a free test number to try first.
2. https://developers.facebook.com → **My Apps** → **Create App** → give it a name → choose the use case
   **Connect with customers through WhatsApp** → pick your business portfolio or create one → **Create
   app**. Then tap **Start using the API**; it opens **API Setup**. If the screen looks different, send me a
   screenshot. (Meta may ask to verify the business; with a company from part 2 this is easier.)
3. **API Setup**: add the number, verify it by SMS. Note the **Phone number ID**.
4. **WhatsApp Manager** → **Message templates** → **Create template**: category **Utility**, name
   `session_reminder`, language **English**, body exactly:
   ```
   Hello {{1}}, this is a reminder of your appointment {{2}} at {{3}} with {{4}}. To change it, please contact {{5}}. Thank you.
   ```
   Sample values: `Maya`, `tomorrow, Thursday 10 December`, `10:00 AM, Hamra Physio Center`, `Karim Haddad`,
   `Karim Haddad (70 123 456)`. Submit; approval usually takes minutes to a day.

   **Other languages (optional, any time later).** Each therapist chooses the language of messages to
   clients. Until a language is approved here, their clients get the English message. To add one: open the
   `session_reminder` template → **Add language** → paste the body below → submit. When Meta approves it,
   add its code to the `WHATSAPP_LANGS` secret (step 7). Ask a native speaker to read each one first.

   | Language | Code | Body |
   |---|---|---|
   | French | `fr` | `Bonjour {{1}}, nous vous rappelons votre rendez-vous {{2}} à {{3}} avec {{4}}. Pour le modifier, merci de contacter {{5}}. Merci.` |
   | Arabic | `ar` | `مرحبًا {{1}}، نذكّرك بموعدك {{2}} الساعة {{3}} مع {{4}}. لتغيير الموعد، يُرجى التواصل مع {{5}}. شكرًا لك.` |
   | Spanish | `es` | `Hola {{1}}, le recordamos su cita {{2}} ({{3}}) con {{4}}. Para cambiarla, contacte con {{5}}. Gracias.` |
   | German | `de` | `Hallo {{1}}, wir erinnern Sie an Ihren Termin {{2}} um {{3}} bei {{4}}. Zum Ändern melden Sie sich bitte bei {{5}}. Vielen Dank.` |
   | Portuguese | `pt` | `Olá {{1}}, lembramos a sua consulta {{2}} ({{3}}) com {{4}}. Para alterar, entre em contato com {{5}}. Obrigado.` |

   Sample values for the reviewers, in French: `Maya`, `demain, jeudi 10 décembre`, `10:00, Centre Hamra`,
   `Karim Haddad`, `Karim Haddad (70 123 456)`. A native speaker reads each body before you submit it (part 1i).
   Spanish and Portuguese put the time in brackets on purpose: "a las" and "às" are wrong at one o'clock
   ("a la 1:00", "à 1:00"), and a registered wording cannot change with the hour. The Portuguese body is
   Brazilian, like the app's own Portuguese: in WhatsApp Manager choose "Portuguese (BR)" for it; if you
   choose "Portuguese (POR)" instead, write `pt:pt_PT` in the secret.
5. **A permanent token:** Meta **Business Settings** → **Users** → **System users** → **Add** (admin) → **Add
   assets** → your app, full control → **Generate new token** with the permissions
   `whatsapp_business_messaging` and `whatsapp_business_management`. Copy it. It is secret.
6. **Add a payment method:** WhatsApp Manager → **Settings** → **Payment**.
7. **Supabase** → **Edge Functions** → **Secrets**, add:
   - `WHATSAPP_TOKEN`: the token from step 5;
   - `WHATSAPP_PHONE_NUMBER_ID`: the ID from step 3;
   - `WHATSAPP_LANGS`: the languages Meta has approved, separated by commas: `en` at first, `en,fr,ar` later;
   - `CRON_SECRET`: make up a long password (letters and digits). Only the database's timer knows it, so
     nobody else can start a sending run. Without it the function refuses every call.
8. **Start the 5-minute timer.** Supabase → **SQL Editor**:
   1. Run this once, with the same password as `CRON_SECRET` between the quotes (it is stored encrypted in
      Supabase Vault):
      ```sql
      select vault.create_secret('YOUR-PASSWORD', 'cron_secret');
      ```
   2. Then copy all of https://github.com/akiki-joseph/Junctura/blob/main/supabase/reminders-cron.sql →
      paste → **Run**. (If you ran an older version of that file before, run it again.)
9. **Switch sending on, on the server:** Supabase → **Edge Functions** → **Secrets** → name `AUTO_REMIND_LIVE`,
   value `on`. This is the master switch: to stop every automatic reminder at once, delete it or set it to
   `off`.
10. **Tell me it is set up.** Until then the app hides the setting, so nobody turns on reminders that cannot
    be sent. I switch it on in the app (`autoRemindLive` in `www/config.js`; one merge).
11. **Try it.** In the app: **Settings → Client reminders** → tick **Junctura sends them on WhatsApp** → "The
    evening before". Book a session tomorrow with your own number as the client and wait for 8 pm. The
    session's details then show "WhatsApp sent by Junctura". (If you book it after 8 pm, the reminder is
    late: before 9 pm it goes out within 5 minutes, after 9 pm it waits for 8 the next morning. A late
    reminder is never sent in the night.)
    Read the message on the phone that received it: it ends with your name and your phone number in
    brackets. The app puts an invisible mark in front of that number so that it reads in the right order
    after a name written in Arabic. WhatsApp has not been tried with that mark yet: if the session's details
    show a refusal instead, send me the reason it shows.

12. **The website says it again.** In the same merge as step 10 the home page (`site/index.html`) says again
    that reminders go out by themselves, and "(coming soon)" comes off **Automatic WhatsApp reminders** in its
    Pro list. Until then the page offers only the one-tap reminders, because both stores read it as the
    app's page and nobody can have the automatic ones yet. Nothing for you to do: a check fails if I forget.

**Limits that protect Junctura's WhatsApp number** (built in, nothing to set): an account can send 300
reminders in 30 days and 60 in a day (20 and 10 during the free trial), and one phone number receives at
most 3 reminders a day, whoever sends them. Names and places are cut to 40 characters and links are removed.

---

## 6. iPhone and the App Store

**You do not need a Mac.** GitHub builds the iPhone app on its own Macs: every change runs **Build Junctura
for iPhone** (GitHub → **Actions**), which builds the app and checks it. What is missing is your Apple
account: once the four secrets of step 4 are in GitHub, the same run signs the app and sends it to
**TestFlight** (Apple's app for trying an app before it is public), and from there it goes to the App Store.

Two honest notes:
- The building and checking part runs today and is green. The **signing and sending part has never run**,
  because it cannot without your Apple account. It follows Apple's instructions and every build rehearses
  the pieces that need no account. Still, the first real try may stop with a red cross: tell me which step
  is red and what it says, and I fix it.
- The iPhone app has no phone-calendar sync yet and no automatic SMS (Apple does not let an app send SMS by
  itself). In Settings it shows **Bring in your calendar** with one button, **Import a calendar file
  (.ics)**, where Android shows **Phone calendar**. Everything else is the same app, and automatic WhatsApp
  reminders (part 5) work the same.

1. **Apple Developer Program** ($99 a year), with the account type you decided in part 2. On your iPhone:
   install the **Apple Developer** app → **Account** → **Enroll Now**. Or on the web:
   https://developer.apple.com/programs/enroll/ . As an organisation Apple asks for the company's legal name,
   its D-U-N-S number and a website, and phones you to confirm; allow a week. As an individual, about 2 days.
2. **Register the app's identifier.** https://developer.apple.com/account/resources/identifiers/list → the
   blue **+** → **App IDs** → **Continue** → **App** → **Continue** → Description `Junctura`, Bundle ID
   **Explicit**: `com.junctura.app` → **Continue** → **Register**. No boxes need ticking.
3. **Create the app in App Store Connect.** https://appstoreconnect.apple.com → **Apps** → **+** → **New
   App** → Platform **iOS**, Name `Junctura` (if Apple says the name is taken, try `Junctura: Practice
   Manager`), Primary language **English (U.S.)**, Bundle ID `com.junctura.app`, SKU `junctura`, User Access
   **Full Access** → **Create**.
4. **A key that lets GitHub sign and upload, and the four GitHub secrets.** App Store Connect → **Users and
   Access** → **Integrations** → **App Store Connect API** → **Team Keys** → **+** (the first time Apple asks
   you to "Request Access"; accept). Name `GitHub`, Access **Admin** (a lower role cannot sign) →
   **Generate**. Copy the **Issuer ID** (the long code above the list) and the **Key ID** (10 letters and
   digits), and **Download** the key: a small file named `AuthKey_XXXXXXXXXX.p8`. Apple lets you download it
   **once**; keep a copy somewhere safe.

   Then GitHub → the Junctura repository → **Settings** → **Secrets and variables** → **Actions** → **New
   repository secret**, four times:

   | Name | Value |
   |---|---|
   | `APPLE_TEAM_ID` | your Team ID: https://developer.apple.com/account → **Membership details** → Team ID (10 letters and digits) |
   | `ASC_KEY_ID` | the Key ID |
   | `ASC_ISSUER_ID` | the Issuer ID |
   | `ASC_KEY_P8` | the text inside the `.p8` file: open it with a text editor, copy **everything** from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----`, and paste |

   These four stay in GitHub only. Do not send the `.p8` file or its text to anyone, me included.
5. **Subscriptions.** Do part 4 (4.2, 4.3, 4.4 and the `appl_` key in 4.5). Apple rejects an app whose
   paywall cannot sell, so this comes before asking for review, but it is not needed to try the app yourself.
6. **Send the first build to TestFlight.** GitHub → **Actions** → **Build Junctura for iPhone** → **Run
   workflow** → **Run**. If step 5 is not finished and you only want to see the app on your own iPhone, tick
   the box *"Send to TestFlight even though the iPhone subscription key is not in the app yet"*. It takes 20
   to 30 minutes, sometimes longer when GitHub's Macs are busy. A green tick on **sign and send to
   TestFlight** means Apple has the build. If the run turns red without having done anything (GitHub says the
   job "was not acquired by Runner"), no Mac was free: open the run and tap **Re-run jobs**. After this first
   time, every merge into `main` that changes the app sends a new build by itself, once the `appl_` key of
   step 5 is in the app. Until then those runs stay green with a warning ("checked but not sent to
   TestFlight") and send nothing; a run you start by hand without the box ticked stops and says why.
7. **Try it on your iPhone.** App Store Connect → your app → **TestFlight**: the build appears after Apple
   has processed it (5 to 30 minutes; Apple emails you). **Internal Testing** → **+** → make a group → add
   yourself. Install the **TestFlight** app on your iPhone, sign in with your Apple ID, and install Junctura
   from there. Sign in with your Junctura account; the confirmation link in the email opens the app as on
   Android. Then do the test purchases of part 4.6.

   **Six things to look at on a real iPhone**, because I could only try them with a stand-in:
   1. Tap any field (sign-in email, a client's name, a note): the screen must not zoom in.
   2. The clock and battery at the top stay readable on the sign-in screen, the PIN screen and Today, in
      light and in dark.
   3. On a client's file tap **Call**, then **WhatsApp**: each opens the right app.
   4. Book a session: a sheet **Get a reminder before each session?** appears. Tap **Allow notifications**.
      When the notification comes, tap it: the session opens and WhatsApp follows with the message ready.
   5. iPhone **Settings** → **Display & Brightness** → **Text Size**, move it up, return to Junctura: the text
      is larger.
   6. Make an invoice and tap **Save and share PDF**; then client's file → **Details** → **Export record**:
      each opens the iPhone's share sheet with a PDF. In a long sheet (a new note), the Save buttons stay
      above the home bar.
8. **The App Review pack.** App Store Connect → your app → the version page (**1.0 Prepare for Submission**).
   Fill it in like this.
   - **Screenshots:** only the **6.9-inch iPhone** set is needed (the app is iPhone only, so no iPad set).
     Ask me for them; I make these six from the app itself: Today, a client's file, the calendar, the
     exercise library, a client's exercise page, the Money screen.
   - **Description, keywords, promotional text:** ask me for them. It names only the languages a native
     speaker has read (part 1i). The description must end with these two
     lines (Apple requires both links for a subscription):
     `Terms of use: https://akiki-joseph.github.io/Junctura/terms.html` and
     `Privacy policy: https://akiki-joseph.github.io/Junctura/privacy.html`
   - **Support URL:** `https://akiki-joseph.github.io/Junctura/` · **Marketing URL:** leave empty.
   - **App Information** (left menu): Category **Medical** (secondary **Business**); **Privacy Policy URL**
     `https://akiki-joseph.github.io/Junctura/privacy.html`; **License Agreement**: leave Apple's standard one
     (our terms contain the Apple clauses and are linked from the description and inside the app).
   - **Age rating:** answer **None / No** to every question except the one about **medical or treatment
     information**: there choose the mildest "yes" (**Infrequent/Mild**), because the exercise library
     describes rehabilitation exercises. The rating Apple then shows is fine for a professional tool.
   - **App Privacy** (left menu) → **Get Started** → *Yes, we collect data*. Tick exactly these and nothing
     else, and for **each one** answer: used for **App Functionality** only; **linked to the user's
     identity: Yes**; **used for tracking: No**. The one exception is **Purchase History**: tick **App
     Functionality** and **Analytics** (the subscription service, RevenueCat, asks every app that uses it
     to: its dashboard shows us totals of subscriptions).

     | Section | Tick |
     |---|---|
     | Contact Info | Name · Email Address · Phone Number · Physical Address |
     | Health & Fitness | Health |
     | Financial Info | Other Financial Info |
     | User Content | Other User Content |
     | Identifiers | User ID |
     | Purchases | Purchase History (App Functionality **and Analytics**) |

     The file inside the app (`native/ios/PrivacyInfo.xcprivacy`) says the same; the two must match.
     Do **not** tick **Location**: on Apple's form the subscription service does not count as collecting
     it (it is different on Google's form, part 3).
     Do **not** tick **Contacts**: Apple means the phone's address book, which Junctura never reads. The
     name, phone or email of a referring doctor, and the name of a parent or guardian who signs a consent,
     are typed by the professional and are covered by Name, Phone Number, Email Address and Other User
     Content. Nothing is ticked for the calendar either: the iPhone app does not use it.
   - **In-App Purchases and Subscriptions** (on the version page): **+** → add both subscriptions. The first
     subscriptions are reviewed together with the app.
   - **Build:** **+** → choose the build from TestFlight. The export compliance question does not appear: the
     app already declares that it uses only the phone's standard encryption (HTTPS). If Apple asks anyway,
     answer: uses encryption → **only standard encryption algorithms provided by the operating system** → no
     documentation needed.
   - **App Review Information:** **Sign-in required**: tick it and give the email and password of the
     **review account** from part 3. Contact: your name, phone and email. **Notes:** paste this text.

     ```
     Junctura is a practice-management app for licensed physiotherapists and rehabilitation
     professionals: appointments, client files, treatment notes, home exercise programs, invoices.
     It is a professional tool. It gives no medical advice or diagnosis to the public, is not a
     medical device, and does not use HealthKit. Outcome-measure thresholds and exercise doses are
     reference values the professional can change.

     SIGN IN: use the demo account above. It is already confirmed and holds sample data only
     (invented clients).

     SUBSCRIPTION (Junctura Pro, monthly and yearly, one subscription group): open
     Settings > Account > "See Pro" (or "Upgrade"). The paywall shows the price and period of each
     plan, the auto-renewal terms, Restore purchases, and links to the Terms of use and Privacy policy.
     Features that need Pro: more than 20 clients, client exercise pages, new invoices and letters.
     To see one: open a client > "Invoice" > choose sessions > a preview opens > "Save and share PDF"
     hands a PDF to the iOS share sheet.

     ACCOUNT DELETION: Settings > Account > Delete my account.

     OTHER APPS: the Call, WhatsApp and Email buttons hand over to those apps; Junctura itself sends
     nothing from the phone. Exercise links open a web page for the therapist's client
     (https://akiki-joseph.github.io/Junctura/p/); clients do not need the app or an account.

     PERMISSIONS: notifications only (reminders of the user's own sessions). The app asks after the
     first session is booked, on a sheet titled "Get a reminder before each session?", not at launch.
     The iPhone app has no calendar access and no SMS feature. No tracking, no ads, and no
     analytics of how the app is used.

     DATA: records are entered by the professional about their own clients and stored in the
     professional's private account. Privacy policy:
     https://akiki-joseph.github.io/Junctura/privacy.html
     ```
   - **Availability** (left menu → **Pricing and Availability**): price **Free**; choose the countries on
     purpose, as in part 3 step 8.
9. **Add for Review** → **Submit**, once the physiotherapist has reviewed the clinical content (part 1h).
   Apple usually answers in one to three days. If it rejects, send me the
   whole message; most rejections are answered with a short reply or a small change.
10. **After the approval: a new number for the next build.** After Apple approves a version, the next build
    must carry a higher version number. Tell me "make it 1.0.1" before the next merge, or the iPhone upload
    is refused: Apple closes 1.0.0 the moment it is approved, and every later merge would turn **sign and
    send to TestFlight** red until the number is raised. Android is not affected.

---

## 7. Your own website address for client links (optional)

Today the link a client receives starts with `akiki-joseph.github.io/Junctura/`, which shows your GitHub
name. With your own address (a "domain") it becomes, for example, `junctura.app/p/…`. Old links keep
working: GitHub forwards them to the new address.

1. **Buy the domain** (about $10 to $20 a year) at a registrar such as Namecheap, Cloudflare or Porkbun. Search
   for a name you like (`junctura.app`, `junctura.health`, `getjunctura.com`…) and buy one that is free. Turn
   on automatic renewal: if the domain lapses, every client link stops working.
2. **Point it at GitHub.** In the registrar's **DNS** settings for the domain, add these records (delete any
   "parking" records the registrar put there):

   | Type | Name (host) | Value |
   |---|---|---|
   | A | `@` | `185.199.108.153` |
   | A | `@` | `185.199.109.153` |
   | A | `@` | `185.199.110.153` |
   | A | `@` | `185.199.111.153` |
   | CNAME | `www` | `akiki-joseph.github.io` |

3. **Tell GitHub.** GitHub → the Junctura repository → **Settings** → **Pages** → **Custom domain** → type the
   domain (for example `junctura.app`) → **Save**. Wait for "DNS check successful" (minutes, sometimes up to a
   day), then tick **Enforce HTTPS**.
4. **Tell me the domain.** I change `siteUrl` in `www/config.js` (one line; it is where the app builds client
   links from), and the addresses in this guide and in the store listings' texts. You merge; from the next
   build, new links use the new address.
5. **Update the addresses you typed elsewhere:** Play Console (privacy policy, account deletion, website) and
   App Store Connect (privacy policy, support URL, the two lines in the description). The old addresses keep
   forwarding, so nothing breaks if this takes you a few days.

Your own domain can also carry a professional email address (for example `hello@your-domain`); when you have
one, tell me and I replace the Gmail address on the website.

---

## 8. Every secret, and where it goes

"Secret" means: paste it only in the place named, never in chat, email or the code.

**GitHub** → the repository → **Settings** → **Secrets and variables** → **Actions**

| Name | What it is | Set in |
|---|---|---|
| `KEYSTORE_BASE64` | The key that signs the directly installed Android app, so updates install over your friend's app. Already there. Never replace it. | done |
| `UPLOAD_KEYSTORE_BASE64`, `UPLOAD_KEYSTORE_PASSWORD` | The key that signs the Google Play version | part 3 step 3 |
| `SUPABASE_ACCESS_TOKEN` | Lets GitHub put the server functions on Supabase | part 4.4 step 4 |
| `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` | Let GitHub sign the iPhone app and send it to TestFlight | part 6 step 4 |

**Supabase** → **Edge Functions** → **Secrets**

| Name | What it is | Set in |
|---|---|---|
| `REVENUECAT_WEBHOOK_AUTH` | The password RevenueCat sends with each store event | part 4.4 step 1 |
| `REVENUECAT_API_KEY` | RevenueCat's secret key (`sk_…`), so the server can check a subscription | part 4.4 step 2 |
| `REVENUECAT_SANDBOX` = `allow` | Accepts test purchases. **Delete before opening to the public.** | part 4.4 step 3, removed in 4.7 |
| `REVENUECAT_ENTITLEMENT` | Only if the entitlement is not named `pro`. Leave it out. | not needed |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Junctura's WhatsApp number at Meta | part 5 step 7 |
| `WHATSAPP_LANGS` | The template languages Meta approved, for example `en,fr,ar` (not really secret) | part 5 step 7 |
| `WHATSAPP_TEMPLATE`, `WHATSAPP_LANG`, `WHATSAPP_API_VERSION` | Only if the template has another name than `session_reminder`, its English was created as "English (US)" or "English (UK)" instead of "English" (then `WHATSAPP_LANG` = `en_US` or `en_GB`), or Meta retires the API version the code uses. Leave them out. | not needed |
| `CRON_SECRET` | The password only the database's timer knows | part 5 step 7 |
| `AUTO_REMIND_LIVE` = `on` | The server's master switch for automatic reminders (not really secret) | part 5 step 9 |

**Supabase** → **SQL Editor** (stored encrypted in Supabase Vault)

| Name | What it is | Set in |
|---|---|---|
| `cron_secret` | The same password as `CRON_SECRET`, for the timer to send | part 5 step 8 |

**Kept by you, outside every website** (a password manager, plus a copy somewhere else)

| What | Why |
|---|---|
| The Apple `.p8` file | Apple lets you download it once |
| A copy of the upload key's two values | To sign the Google Play version if the GitHub secrets are ever lost |
| The Supabase database password and service-role key | They open every account's data. They are never needed in GitHub or in the app; do not paste them anywhere. |

**Not secret: these live in the code** (`www/config.js`), and you send them to me in chat

| Name | What it is | Set in |
|---|---|---|
| `supabaseUrl`, `supabaseKey` | The project's address and public key. The database's own rules protect the data. | done |
| `siteUrl` | The website's address, the start of every client link | part 7 |
| `revenuecatKey` (`goog_…`) | Google Play selling switch | part 4.5 |
| `revenuecatKeyIos` (`appl_…`) | App Store selling switch | part 4.5 |
| `revenuecatEntitlement` | The entitlement's name in RevenueCat, `pro`. Change it only together with the server's `REVENUECAT_ENTITLEMENT`. | done |
| `autoRemindLive` | Shows the automatic-reminders setting in the app | part 5 step 10 |

---

## What each part unlocks

| Done | Then |
|---|---|
| 1 | This work is live for your friend; the clinical content and the translations have been read by people who can judge them |
| 2 | You know which kind of account to open, and the company is on its way |
| 3 | Testers can install Junctura from Google Play |
| 4 | The paywall sells Pro in both stores and the money reaches you |
| 5 | Pro users' clients get WhatsApp reminders automatically |
| 6 | Junctura on your iPhone through TestFlight, then in the App Store |
| 7 | Client links show your own address |
