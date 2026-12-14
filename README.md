# Junctura: Android app for a physiotherapy practice

Junctura replaces the email calendar. It keeps the appointments, the clients' files, the treatment notes and the money in one app, for the clinics you work at and for your own clients. It works offline, and the data stays on the phone.

GitHub builds the APK for free in the cloud; nothing needs installing on a computer.

## What it does

**Today (dashboard)**
* The day's sessions, plus "How did these go?" for past sessions still marked as booked. One tap marks a session done and paid, or a no-show, so the numbers stay right.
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
* **Import from phone calendar** reads the appointments already in your Google calendar (last 12 months and next 12, repeating ones included) and adds them, with the clinic and service you pick. It never imports the same one twice.
* **Add my sessions to the calendar automatically**: every session you book, move or cancel in Junctura is updated in your Google calendar, so it also shows in Gmail and on your computer.
* **Automatic SMS reminders**: 1 hour before each session (or 30 min, 2 h, 3 h, or the evening before), the phone sends the client an SMS by itself, from your own number, even when the app is closed. You get a "Reminder SMS sent" notification, and the appointment shows when it went out. Normal SMS rates of your line apply. **Settings → Client reminders → Send test SMS** tries it on your own number.
* Prefer WhatsApp? Choose **Notify me to send it on WhatsApp**: the notification opens WhatsApp with the reminder typed, and you tap send. WhatsApp doesn't let apps send messages by themselves.

**Made for physio work**
* **Today** opens on a dial of the working day, like a goniometer: every session is an arc, a needle shows the time, and the middle counts down to the next client.
* **Pain map**: tap where it hurts on a front and back body figure in each client's file (mild, moderate, severe).
* **Exercise library**: 800 exercises in 40 areas. Numbers 1–500 are the clinic's rehabilitation catalogue in 25 areas (neck to hand dexterity, aquatic, return to sport, breathing and pelvic floor). Numbers 501–800 add 15 areas written for Junctura: vestibular and dizziness, knee replacement, ACL, hip replacement and shoulder repair progressions, gym machines and cables, free weights, plyometrics and agility, running drills, McKenzie and spinal stabilisation, nerve mobility, jaw (TMJ), falls prevention, pregnancy and postnatal, and stretching. Each exercise has an animated figure with a real body shape. The working muscles are drawn on the body in coral and glow brighter as the effort builds; a faint target pose and an arrow show where the movement goes; a caption says what to do at each moment (move slowly, hold, return slowly, relax). Each also has its movement cue and its supervision or advanced-stage label. Open it from **Clients → Exercise library**.
* **Home exercises**: build a client's program from the library (3 sets × 12 reps by default, editable) or add your own. **Send to the client** puts it on a private web page and sends the link on WhatsApp. The client sees each exercise animated with its dose, cue and the muscles it works, can follow a guided session (it counts the reps, times the holds, rests between sets, can count out loud and keeps the screen on) ticks each exercise when done and rates how much pain they felt. The program card in the app shows on which of the last 7 days the client did them, and their latest pain rating. Changing the program updates the same link; deleting the client removes the page.
* **Monthly goal**: set the income you want; a ring shows how far you are and how many more sessions it takes.
* **Reach out**: birthdays to wish and clients who stopped coming, each with a ready message.
* **Receipts**: send a receipt on WhatsApp after a paid session.

**Clinical records**
* **Plan of care** for each client: diagnosis, planned number of sessions with a progress bar ("Session 4 of 10" on each appointment), goals to tick off, a red-flag screening checklist, a reminder when a progress review is due, and discharge with a summary.
* **Outcome measures**: pain (0–10), range of motion in degrees, strength (0–5), the Patient-Specific Functional Scale and any other measure, each with a trend line and the change since the first reading. Pain scores from treatment notes join the pain line by themselves.
* **Consent**: the client reads the consent text and signs on the phone screen. The text can be edited in Settings.

**Documents**
* **Invoices and receipts** as a clean image with a number (INV-0001…), your details and signature, ready to send on WhatsApp or email. From an appointment, or for a client's unpaid sessions, this month's sessions or the last one.
* **Progress reports and discharge letters** for the referring doctor, filled in by themselves with the diagnosis, sessions attended, outcome measures (first → latest), goals and home program, plus your own assessment.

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
* **Treatment notes** with a 0–10 pain score and optional S/O/A/P headings. A small chart shows how the pain score changes over time.

**Money**
* A profit-and-loss summary for each month: income, session costs, expenses, net profit, collected and not paid yet.
* A list of everyone who owes money, with a one-tap "Paid" button.
* Expenses (rent, equipment, supplies…). Rent can repeat every month.
* **Export spreadsheet**: a CSV file with every session and expense, which opens in Excel or Google Sheets.

**Settings**
* Your name, currency, clinics, services and prices, working hours, 12- or 24-hour clock and the reminder message.
* **PIN lock**: the app asks for the PIN when it opens and after 3 minutes in the background.
* **Backup and restore**: a backup file you can send to Google Drive, email or WhatsApp, and restore on a new phone.
* Sample data to try the app with, which you can remove in one tap.

## Launching

[docs/LAUNCH.md](docs/LAUNCH.md) lists, in order, what is left to do in Google Play, RevenueCat, Meta (WhatsApp) and Supabase, with the exact clicks.

## Plans and reminders

* **Free trial** (30 days, everything) → **Free** (up to 20 clients, one-tap WhatsApp reminders) or **Junctura Pro** (unlimited clients, automatic WhatsApp reminders, client exercise pages, invoices and letters), sold in the app through Google Play and RevenueCat.
* **Reminders to send** on the Today screen: tomorrow's sessions, one tap each opens WhatsApp with the message ready. Works on every phone and store.
* **Automatic WhatsApp reminders** (Pro): Junctura's server sends them from Junctura's WhatsApp Business number at the chosen time, with the therapist's name and number in the message, even when the phone is off. The appointment shows whether each one went out.

## The versions of the app

* **Junctura.apk** (GitHub Releases, installed by hand): sends reminder SMS by itself.
* **Junctura.aab** (Google Play): Google only lets the phone's own SMS app send SMS by itself, so this version reminds by notification instead (tap it and WhatsApp opens with the message ready). It is built on every change as the `Junctura-play-aab-…` artifact of the **Build Junctura APK** run, and signed for Play once the upload key is added as the `UPLOAD_KEYSTORE_BASE64` and `UPLOAD_KEYSTORE_PASSWORD` secrets.

* **Junctura for iPhone** (TestFlight, then the App Store): built on one of GitHub's Macs by the **Build Junctura for iPhone** run, so nobody needs to own a Mac. It is the same app without the phone-calendar sync (not built for iPhone yet) and without automatic SMS (an iPhone does not let an app send SMS by itself). Every change is built and checked; it is signed and sent to TestFlight once the Apple secrets are added (`docs/LAUNCH.md` part 5).

Both Android versions target Android 16, as Google Play requires. The version number both stores show is the `"version"` line in `package.json`; the build number goes up by itself. The privacy policy, terms and account deletion pages are on the website (`site/`).

## Getting the APK

GitHub builds `Junctura.apk` every time something changes on `main` (the **Build Junctura APK** run in the **Actions** tab, about 5–8 minutes). To build again without changing anything, open **Actions → Build Junctura APK → Run workflow**.

1. On the phone, open this repo on github.com and sign in → **Releases** → the newest **Junctura 1.0.0 (build N)** → tap **Junctura.apk**.
2. Open the downloaded file, allow installs from this source, then tap **Install**. If Play Protect warns about an unknown app, tap **More details → Install anyway** (it warns because the app isn't from the Play Store).

Updates install over the old app and keep all the data, because every build is signed with the same key.

## Keep the repo private

* The `keystore` folder holds the app's signing key. Anyone who has it can build an "update" the phone would accept.
* Keep a copy of the `keystore` folder somewhere safe. If the key is lost, the phone has to uninstall the app before it can install a new build, and uninstalling **deletes all the app's data** (back up first).
* To keep the key out of the repo, add it as a secret instead. Turn it into text (Mac: `base64 -i keystore/debug.keystore | pbcopy`), then go to **Settings → Secrets and variables → Actions → New repository secret**, name it `KEYSTORE_BASE64` and paste. After that you can delete the `keystore` folder from the repo.

e email calendar

1. On a computer, open **calendar.google.com → ⚙ Settings → Import & export → Export**. This downloads a zip with one `.ics` file per calendar. (In Outlook: **File → Save Calendar**.)
2. Send the `.ics` file to the phone, for example by email or WhatsApp to yourself.
3. In Junctura, open **Settings → Import Google / Outlook calendar** and pick the file.
4. Choose the service and price to use, and whether past appointments count as done and paid. Then tap **Import**.

Appointments from the last 12 months and the next 12 months come in. Weekly repeating events are expanded into separate sessions. Importing the same file twice doesn't create duplicates.

## Moving over from the email calendar

1. Make sure the Gmail account is on the phone (phone **Settings → Accounts**) and its calendar syncs.
2. In Junctura open **Settings → Phone calendar → Import from phone calendar** and allow calendar access.
3. Pick the calendar with your Gmail address, the clinic, whose clients they are and the service. Then tap **Import**.
4. To keep the calendar up to date from now on, tick **Add my sessions to the calendar automatically** and pick the same calendar.

No Gmail on the phone? On a computer, export the calendar from **calendar.google.com → ⚙ Settings → Import & export → Export**, send the `.ics` file to the phone and use **From a file (.ics)**.

## Keep a backup

All the data lives inside the app on that one phone. If the phone is lost, or the app is uninstalled, the data goes with it. The Today screen reminds you when the last backup is more than 14 days old.

To back up, tap **Back up** and save the file to Google Drive, or email it to yourself. On a new phone, install the app, then go to **Settings → Restore a backup**.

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

If the website address changes (for example a custom domain), change `siteUrl` in `www/config.js`. Without the cloud, or when the phone is offline, the link carries the program itself after the `#`, so it still opens (without the ticks reaching the app).
