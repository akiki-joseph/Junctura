# Junctura: the practice app for physiotherapists and rehabilitation professionals

Junctura replaces the email calendar. It keeps the appointments, the clients' files, the treatment notes and the money in one app, for the clinics you work at and for your own clients. It works offline, keeps the data on the phone and, with an account, in a private cloud copy. It is made to be used in any country, on Android and on iPhone.

GitHub builds the Android and iPhone apps for free in the cloud; nothing needs installing on a computer.

## What it does

**Today (dashboard)**
* The day's sessions, plus "How did these go?" for past sessions still marked as booked. One tap marks a session done and paid, or a no-show, so the numbers stay right.
* **Notes to write**: under the day's sessions, done sessions of the last 7 days that have no treatment note yet (can be hidden). On by default on a new install; off on an app updated from an earlier version until **Settings → Treatment notes → Show done sessions without a note on Today** is ticked.
* Net profit, income, sessions done and money owed, for this week, this month, last month or this year.
* A chart of income, expenses and profit for the last 6 months.
* Income by service, average price per session, no-show rate, new clients and the busiest day.

**Calendar**
* A day view with a timeline (tap an empty time to book it, swipe to change day), plus a month view and a list of the next 30 days.
* Repeating bookings: every week, twice a week, every 2 weeks, every day or every other day, for 2 to 20 sessions.
* A warning when a booking overlaps another one.

**Clinics**
* Add each clinic you work at, with two numbers: the **%** it keeps from your own clients (for example 30%) and the **fixed amount** it pays you for each of its clients (for example $15).
* Each booking says where it happens and whose client it is. The app works out the clinic's share and what you get: a $40 session with your own client gives the clinic $12 and you $28. A clinic's client gives you $15.
* The dashboard and Money screen show your income after the clinics' share, split by clinic.

**Phone calendar and reminders**

The phone calendar is in the Android app. Before Android asks for the permission, the app explains on a sheet of its own what it reads and what it writes into the calendar.
* **Import from phone calendar** reads the appointments already in your Google calendar (last 12 months and next 12, repeating ones included) and adds them, with the clinic and service you pick. It never imports the same one twice.
* **Add my sessions to the calendar automatically**: every session you book, move or cancel in Junctura is updated in your Google calendar, so it also shows in Gmail and on your computer.
* **Automatic SMS reminders** (only in the Android app installed from GitHub): 1 hour before each session (or 30 min, 2 h, 3 h, or the evening before), the phone sends the client an SMS by itself, from your own number, even when the app is closed. You get a "Reminder SMS sent" notification, and the appointment shows when it went out. Normal SMS rates of your line apply. **Settings → Client reminders → Send test SMS** tries it on your own number.
* Prefer WhatsApp? Choose **Notify me to send it on WhatsApp**: the notification opens WhatsApp with the reminder typed, and you tap send. WhatsApp doesn't let apps send messages by themselves.

**Made for physio work**
* **Today** opens on a dial of the working day, like a goniometer: every session is an arc, a needle shows the time, and the middle counts down to the next client.
* **Pain map**: tap where it hurts on a front and back body figure in each client's file (mild, moderate, severe).
* **Exercise library**: 800 exercises in 40 areas. Numbers 1–500 are the clinic's rehabilitation catalogue in 25 areas (neck to hand dexterity, aquatic, return to sport, breathing and pelvic floor). Numbers 501–800 add 15 areas written for Junctura: vestibular and dizziness, knee replacement, ACL, hip replacement and shoulder repair progressions, gym machines and cables, free weights, plyometrics and agility, running drills, directional preference and spinal stabilization, nerve mobility, jaw (TMJ), falls prevention, pregnancy and postnatal, and stretching. Each exercise has an animated figure with a real body shape. The working muscles are drawn on the body in coral and glow brighter as the effort builds; a faint target pose and an arrow show where the movement goes; a caption says what to do at each moment (move slowly, hold, return slowly, relax). Each also has its movement cue and, where it applies, the label **Teach in clinic first** or the advanced-stage label. Open it from **Clients → Exercise library**.
* **Home exercises**: build a client's program from the library or add your own. Each exercise starts with the usual dose for its kind (a stretch 3 × 30 s, a muscle-setting exercise 10 × 5 s hold, a plain strengthening move 3 × 12) and the dose is set with numbers: sets, reps or seconds, hold, side, times a day and a short note. An exercise marked **Teach in clinic first** asks before it becomes homework, and the client's file then names it. **Send to the client** puts it on a private web page and sends the link on WhatsApp. The page is in the client's language (English, Arabic, French, Spanish, German or Portuguese; exercise names and cues are in English for now). The client sees each exercise animated with its dose, cue and the muscles it works, can follow a guided session (it counts the reps, times the holds, counts reps that are each held for some seconds, rests between sets, can count out loud and keeps the screen on), ticks each exercise when done and rates how much pain they felt. The dose is shown exactly as you wrote it unless the page understood every word of it ("3 × 12", "3 sets of 12", "2 x 30 s", "10 reps, 5 second hold"…), and a dose it cannot count never finishes by itself. The program card in the app shows on which of the last 7 days the client did them, and their latest pain rating. A rating of 7 or more in the last 3 days puts the client first under **Reach out** on Today. Changing the program updates the same link; deleting the client removes the page.
* **Monthly goal**: set the income you want; a ring shows how far you are and how many more sessions it takes.
* **Reach out**: birthdays to wish and clients who stopped coming, each with a ready message.
* **Send receipt**: the receipt as a WhatsApp message after a paid session (the PDF is under Documents below).

**Clinical records**
* **Clinical alerts** at the top of the client's file, on the appointment and in the booking form: precautions, contraindications, allergies and relevant medical history.
* **Plan of care** for each client: diagnosis with an optional code typed by hand, affected side, onset and surgery dates, who referred the client, planned number of sessions with a progress bar ("Session 4 of 10" on each appointment), goals to tick off, red-flag screening that records "none found", the day and the action taken, a reminder when a progress review is due (after a number of sessions or of weeks), and discharge with a summary. Earlier plans stay in the file.
* **Outcome measures**: pain (0–10), range of motion in degrees, strength (0–5), the Patient-Specific Functional Scale, timed and performance tests (Timed Up and Go, 30-second chair stand, five times sit to stand, 6-minute walk, 10-metre walk speed, single-leg stance, grip), the total score of common questionnaires (Roland-Morris, Oswestry, Neck Disability Index, QuickDASH, KOOS; the forms themselves are not in the app), a global rating of change, and any other measure. Each has a trend line, the change since the first reading, and whether that change passes the usual threshold for a meaningful one. A reading can be corrected or deleted. Pain scores from treatment notes join the pain line by themselves.
* **Consent**: the client, or a parent or guardian, reads the consent text and signs on the phone screen. Every signing is kept with its date, time and wording, and a copy can be shared as a PDF. The text can be edited in Settings.
* **Body chart history**: when the pain map is changed on a later day, the earlier chart is kept and can be looked at again.

**Documents**
* Every document is a **PDF** on A4 or US Letter with page numbers, your details and signature, shown as a preview first and then shared on WhatsApp or email. Names in any writing (Arabic, Cyrillic, Chinese…) print legibly.
* **Invoices and receipts** with a number (INV-0001…), for an appointment or for a client's unpaid sessions, this month's sessions or the last one, with an optional tax line and tax number. An invoice is a kept record: it takes its number when it is saved, keeps its amounts if a price changes later, and is listed in the client's file and under Money. A wrong one gets **Mark void**; it is never deleted and its number is not used again.
* **Progress reports and discharge letters** for the referring doctor, filled in by themselves with the diagnosis, sessions attended, outcome measures (first → latest, and whether the change is meaningful), goals, body chart and home program, plus your own assessment.
* **Export record**: one client's whole record as a PDF to read or print, or as a data file, for a client who asks for a copy or for the clinician who takes over. Free on every plan.

**Packages and waitlist**
* **Session packages**: sell a course such as 10 sessions for a set price. Each done session is counted off, oldest first, and the client file shows how many are left.
* **Waitlist**: keep a list of clients who want an earlier slot. When a session is cancelled, the appointment shows who to offer the slot to, with a ready WhatsApp message.

**Each appointment**
* Its status: booked, done, no-show or cancelled.
* Paid or unpaid, and how: cash, card, bank transfer, wallet app or insurance.
* **Price and cost per session**, so each session shows its own profit (cost covers things like transport for home visits, tape and consumables).
* **WhatsApp reminder** in one tap from the appointment too. Also Call, Book again and Note.

**Clients**
* A file for each client: phone, email, date of birth, condition, who referred them, address and medical notes.
* Sessions done, total paid, what they still owe, and their upcoming and past sessions.
* **Treatment notes** with a 0–10 pain score, written in four SOAP boxes or in one box, with treatment tags, your own quick phrases, templates and "Copy last note". Each note shows who wrote it and when, and keeps its earlier versions. **Save and sign** locks a note: after that it can only get an addendum or be marked **Entered in error**, which keeps it in the file, struck through. A small chart shows how the pain score changes over time.

**Money**
* A profit-and-loss summary for each month: income, session costs, expenses, net profit, collected and not paid yet.
* A list of everyone who owes money, with a one-tap "Paid" button, including packages sold and not paid yet.
* **Invoices**: every invoice made, with its number, and whether it is paid or void.
* Expenses (rent, equipment, supplies…). Rent can repeat every month.
* **Export spreadsheet**: a CSV file that opens in Excel or Google Sheets. **Money only** has every session and expense with its invoice number; **With clinical columns** adds diagnosis, pain scores, note text and measurements, so it holds health information.

**Settings**
* Your name, country, currency, time zone, date order, clinics, services and prices, working hours, 12- or 24-hour clock, the language of messages to clients and the reminder message. A new install takes these from the phone and asks to confirm the country; an install from before keeps everything as it was.
* What documents print: your details, registration and tax numbers, a line at the foot, paper size, signature and the consent text. How a new note is laid out, and your quick phrases.
* **PIN lock**: the app asks for the PIN when it opens and after 3 minutes in the background.
* **Backup and restore**: a backup file you can send to Google Drive, email or WhatsApp, and restore on a new phone.
* Sample data to try the app with, which you can remove in one tap.

## Launching

[docs/LAUNCH.md](docs/LAUNCH.md) lists, in the order to do them and with the exact clicks, the steps only the owner can do: what is live today, which kind of store account to open (both stores expect an app with patient records to come from a company), Google Play, subscriptions in both stores through RevenueCat, automatic WhatsApp reminders (Meta), the iPhone app with everything App Review asks for, an own website address for client links, and a table of every secret and where it goes.

## Plans and reminders

* **Free trial** (30 days, everything) → **Free** (up to 20 clients, one-tap WhatsApp reminders) or **Junctura Pro** (unlimited clients, automatic WhatsApp reminders, client exercise pages, invoices and letters), sold in the app by Google Play or the App Store ($14.99 a month or $119.99 a year, lower in some countries). Until a store key is put in the app, nothing is sold and the app limits nobody; the server already publishes an exercise page only for an account in its trial or on Pro (otherwise the link carries the program itself). When a plan ends nothing is taken away: records and saved invoices stay and can be exported. A subscription belongs to the account, so Pro works on every phone where the therapist signs in. One trial per email address.
* **Reminders to send** on the Today screen: tomorrow's sessions, one tap each opens WhatsApp with the message ready. Works on every phone and store.
* **Automatic WhatsApp reminders** (Pro): Junctura's server sends them from Junctura's WhatsApp Business number at the chosen time, with the therapist's name and number in the message, even when the phone is off. The appointment shows whether each one went out.

## The versions of the app

* **Junctura.apk** (GitHub Releases, installed by hand): sends reminder SMS by itself.
* **Junctura.aab** (Google Play): Google only lets the phone's own SMS app send SMS by itself, so this version reminds by notification instead (tap it and WhatsApp opens with the message ready). It is built on every change as the `Junctura-play-aab-…` artifact of the **Build Junctura APK** run, and signed for Play once the upload key is added as the `UPLOAD_KEYSTORE_BASE64` and `UPLOAD_KEYSTORE_PASSWORD` secrets.

* **Junctura for iPhone** (TestFlight, then the App Store): built on one of GitHub's Macs by the **Build Junctura for iPhone** run, so nobody needs to own a Mac. It is the same app without the phone-calendar sync (not built for iPhone yet) and without automatic SMS (an iPhone does not let an app send SMS by itself). Every change is built and checked; it is signed and sent to TestFlight once the Apple secrets are added (`docs/LAUNCH.md` part 6).

Both Android versions target Android 16, as Google Play requires, and neither lets Android copy the app's data to the phone's cloud backup. The version number both stores show is the `"version"` line in `package.json`; the build number goes up by itself.

## The website

`site/` holds the home page, the page clients open from an exercise link (`site/p/`), and the three pages both stores link to: the privacy policy, the terms of use and "Delete your account". The legal pages are written for any country: who is responsible for the data, the companies that receive any of it, sections for the EU, the UK and the United States (no HIPAA Business Associate Agreement is offered yet), and the billing terms of both stores. When the app's data handling changes, these pages change in the same piece of work.

## Getting the APK

GitHub builds `Junctura.apk` every time something changes on `main` (the **Build Junctura APK** run in the **Actions** tab, about 5–8 minutes). To build again without changing anything, open **Actions → Build Junctura APK → Run workflow**.

1. On the phone, open this repo on github.com and sign in → **Releases** → the newest **Junctura 1.0.0 (build N)** → tap **Junctura.apk**.
2. Open the downloaded file, allow installs from this source, then tap **Install**. If Play Protect warns about an unknown app, tap **More details → Install anyway** (it warns because the app isn't from the Play Store).

Updates install over the old app and keep all the data, because every build is signed with the same key.

## The signing key

* The key that signs `Junctura.apk` is not in the repository: it lives only in the GitHub secret `KEYSTORE_BASE64` (**Settings → Secrets and variables → Actions**). Anyone who has it could build an "update" the phone would accept, so it never goes into the code, a chat or an email.
* Keep a copy of it somewhere safe. If the key is lost, the phone has to uninstall the app before it can install a new build, and uninstalling **deletes the app's data on that phone** (an account's data comes back from the cloud at sign-in; without an account, back up first).
* The Google Play and iPhone versions are signed with their own keys, also kept only as GitHub secrets. `docs/LAUNCH.md` part 8 lists every secret.

## Importing a calendar file (.ics)

1. On a computer, open **calendar.google.com → ⚙ Settings → Import & export → Export**. This downloads a zip with one `.ics` file per calendar. (In Outlook: **File → Save Calendar**.)
2. Send the `.ics` file to the phone, for example by email or WhatsApp to yourself.
3. In Junctura on Android, open **Settings → Phone calendar → From a file (.ics)**; on iPhone or in a browser, **Settings → Bring in your calendar → Import a calendar file (.ics)**. Pick the file.
4. Choose the service and price to use, and whether past appointments count as done and paid. Then tap **Import**.

Appointments from the last 12 months and the next 12 months come in. Weekly repeating events are expanded into separate sessions. Importing the same file twice doesn't create duplicates.

## Moving over from the email calendar

On Android:

1. Make sure the Gmail account is on the phone (phone **Settings → Accounts**) and its calendar syncs.
2. In Junctura open **Settings → Phone calendar → Import from phone calendar** and allow calendar access.
3. Pick the calendar with your Gmail address, the clinic, whose clients they are and the service. Then tap **Import**.
4. To keep the calendar up to date from now on, tick **Add my sessions to the calendar automatically** and pick the same calendar.

No Gmail on the phone? On a computer, export the calendar from **calendar.google.com → ⚙ Settings → Import & export → Export**, send the `.ics` file to the phone and use **From a file (.ics)**.

## Keep a backup

With an account, the data is on the phone and in the account, and comes back at sign-in on a new phone. Without an account, it lives inside the app on that one phone: if the phone is lost, or the app is uninstalled, the data goes with it. Either way, the Today screen reminds you when the last backup file is old.

To back up, open **Settings → Backup → Back up now** and save the file to Google Drive, or email it to yourself. On a new phone, install the app, then go to **Settings → Restore a backup**. A backup holds every client's record: keep it somewhere only you can reach.

## Accounts and cloud sync

When `www/config.js` holds a Supabase project URL and its public (anon) key, Junctura asks therapists to sign in or create an account (30-day free trial). Each account's data is stored in Supabase and copied on every device where the therapist signs in, so a lost phone loses nothing. The app keeps working offline and syncs when the connection is back. Settings → Account shows the sync status and has Sync now, Change password, Sign out and Delete my account.

* Database setup: run `supabase/schema.sql` once in the Supabase SQL Editor. It creates the tables and row level security, so an account can only ever read or change its own records.
* Settings that belong to one phone (PIN, theme, calendar link, reminder sending) stay on that phone.
* New accounts get a "Confirm your email" screen. The link in the email opens the app (junctura://auth/callback), which shows "Email confirmed" and signs in. In Supabase, open **Authentication → URL Configuration**, set **Site URL** to `junctura://auth/callback` and add the same address under **Redirect URLs**.
* Forgot password: the app emails a 6-digit sign-in code, then asks for a new password. Changing the password in Settings asks for the current one first.
* Branded emails are in `supabase/email-templates`: paste `confirm-signup.html` into **Authentication → Emails → Confirm signup** and `magic-link.html` into **Magic Link**.
* With `config.js` left empty, the app works on the phone alone, as before.

## The client exercise page (website)

The page clients open from their exercise link lives in `site/` and is published on GitHub Pages by the **Publish the Junctura website** workflow, together with the app's exercise animations and catalogue. Set it up once:

1. In this repo on GitHub open **Settings → Pages** and under **Build and deployment → Source** choose **GitHub Actions**.
2. Open **Actions → Publish the Junctura website → Run workflow**. The site appears at `https://akiki-joseph.github.io/Junctura/` (the client page is `…/p/`). After that it republishes by itself when `site/` or the exercises change.
3. Run `supabase/schema.sql` again in the Supabase SQL Editor. It adds the `shared_programs` table: each program is stored under a long random code that only its link contains, and the page can read that one program and tick its days, nothing else.

If the website address changes (an own domain: `docs/LAUNCH.md` part 7), change `siteUrl` in `www/config.js`; GitHub forwards old links to the new address. Without the cloud, or when the phone is offline, the link carries the program itself after the `#`, so it still opens (without the ticks reaching the app). The page trusts nothing in a link: such a self-carried program is shown with a note that Junctura cannot confirm who sent it, and without the button to message the therapist.

The page's words are in `site/p/index.html`, one dictionary per language. Exercise names and cues come from the English catalogue until a translated one exists: a file `exercises.fr.js` (or `ar`, `es`, `de`, `pt`) with `window.EX_L10N.fr = { 14: ['name', 'cue'], … }`, keyed by exercise number, placed in `site/` or `www/`, is published and used by itself from the next merge. Have a physiotherapist who speaks the language read it first.
