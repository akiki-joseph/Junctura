# Launching Junctura: the steps only you can do

Everything in the app is built and tested. What is left are accounts and settings in other companies'
websites (Google, Meta, RevenueCat, Supabase), which need you to sign in and sometimes pay.
Do them in this order. Each part says how long it takes.

---

## 1. This morning (10 minutes)

**a. Merge the night's work.**
Open https://github.com/akiki-joseph/Junctura/compare/main...claude/launch-ready and merge it.
A new build appears in Releases about 5 minutes later.

**b. Update the database.**
1. Open https://github.com/akiki-joseph/Junctura/blob/main/supabase/schema.sql and tap the copy button (two squares) above the code.
2. Supabase → SQL Editor → **+ New query** → paste → **Run**. It should say "Success". It is safe to run the whole file again.

**c. Give your friend Pro for free** (so the trial ending never locks him out).
In the same SQL Editor, run this with his account's email:
```sql
select public.give_pro('HIS-EMAIL@example.com');
```
It answers "Pro given to …, with no end date." (if it answers "No account uses the email …", the email is not the one he signed up with). Pro given this way is marked as a gift: nothing the stores send can ever change or end it. To give Pro until a date instead, add the date: `select public.give_pro('SOMEONE@example.com', '2027-12-31');`

---

## 2. Google Play (about 1 hour of work, then 14 days of testing)

1. **Developer account.** https://play.google.com/console → sign up as an **individual** ($25 once). Google checks your ID; this can take a few days.
2. **Create the app:** All apps → **Create app** → name **Junctura**, language English, **App**, **Free**, tick the declarations.
3. **Upload key.** The Play version is signed with an "upload key". Tell me "make the upload key" and I will create it and tell you the two values to paste into GitHub → Settings → Secrets and variables → Actions → **New repository secret**: `UPLOAD_KEYSTORE_BASE64` and `UPLOAD_KEYSTORE_PASSWORD`. Keep a copy of both somewhere safe.
4. **The app file.** After that, every build makes `Junctura-play-aab-signed` (GitHub → Actions → newest "Build Junctura APK" → Artifacts). Download it and unzip it: inside is `Junctura.aab`.
5. **Closed test (required for new personal accounts).** Testing → **Closed testing** → Create track → upload `Junctura.aab` → add at least **12 testers** (their Gmail addresses) → they must keep it installed for **14 days**. Then you can apply for production.
6. **App content** (left menu → Policy → App content), use these:
   - Privacy policy: `https://akiki-joseph.github.io/Junctura/privacy.html`
   - Account deletion URL: `https://akiki-joseph.github.io/Junctura/delete-account.html`
   - Ads: **No**. Target audience: **18 and over**. Health apps: tick that it is a tool for health professionals (practice management), not medical advice.
   - Data safety: data collected = name, email, phone numbers, health info (entered by the professional), purchase history; encrypted in transit; users can delete their data; no data shared for advertising.
7. **Store listing:** short description, full description, icon (upload `icons/play-store-512.png` from the repository: open it on GitHub → **Download**), screenshots. Ask me and I will write the texts and make the screenshots.

The version people see on Google Play (and on the App Store) is the `"version"` line in `package.json`, now **1.0.0**. Tell me "make it 1.1.0" when a release deserves a new number; the build number goes up by itself on every build.

---

## 3. Subscriptions: getting paid (1 hour, after step 2.2)

**Recommended plans** (you can change prices any time in Play Console):

| Plan | What it includes | Price |
|---|---|---|
| Free trial | Everything, 30 days (once per email address; up to 20 automatic WhatsApp reminders) | free |
| Free | Calendar, sessions, payments, notes, one-tap WhatsApp reminders, up to 20 clients | free |
| **Junctura Pro** | Unlimited clients, automatic WhatsApp reminders (300/month), client exercise pages, invoices, receipts and letters | **$14.99/month** or **$119.99/year** |

**Lebanon price:** when you set each base plan's price, Play Console lists every country; change Lebanon to **$9.99/month** and **$79.99/year** (Google shows it in Lebanese pounds; pick the amount closest to those). Everyone else pays the main price.

1. **Play Console → Monetize → Products → Subscriptions → Create subscription:** product ID `junctura_pro`, name "Junctura Pro". Add two **base plans**: `monthly` (auto-renewing, 1 month, $14.99) and `yearly` (auto-renewing, 1 year, $119.99), set the Lebanon prices as above, **Activate**.
2. **RevenueCat** (free until you earn $2,500/month): https://app.revenuecat.com → create project "Junctura" → **Add app** → Google Play → package `com.junctura.app` → follow their guide to connect Play ("service account credentials").
3. In RevenueCat: **Entitlements → New** → identifier `pro`. **Products** → add the two Play base plans and attach them to `pro`. **Offerings** → the `default` offering → add packages **Monthly** and **Annual** with those products.
4. **API keys** → copy the **Google Play public key** (starts with `goog_`) and send it to me. It is public, safe to send. I put it in the app and the paywall starts selling.
5. **Webhook** (so the server knows who paid): RevenueCat → Integrations → **Webhooks** → URL `https://rgodkxfkucymoqqatldc.supabase.co/functions/v1/revenuecat-webhook`, **Authorization header**: make up a long password (for example from a password manager). Put the same password in Supabase → Edge Functions → **Secrets** → name `REVENUECAT_WEBHOOK_AUTH`.
6. **Secret key** (so the server can ask RevenueCat directly whether an account has paid; this is what makes a purchase show up in the app within seconds, and what keeps the plan right if a message from the store arrives late or twice): RevenueCat → **API keys** → **Secret API keys** → New → copy it (starts with `sk_`). Supabase → Edge Functions → **Secrets** → name `REVENUECAT_API_KEY`. This one is secret: paste it only there, do not send it to anyone.
7. **While testing only:** purchases made by your testers are "test purchases", and the server ignores those unless you allow them. Supabase → Edge Functions → **Secrets** → name `REVENUECAT_SANDBOX`, value `allow`. **Delete this secret before you open the app to the public**, otherwise anyone with a test account could get Pro without paying.
8. **Put the functions on Supabase** (once; later changes go up by themselves when you merge): Supabase → your avatar → **Account → Access Tokens → Generate new token**, copy it. GitHub → Settings → Secrets and variables → Actions → New repository secret `SUPABASE_ACCESS_TOKEN`. Then GitHub → Actions → **Deploy the server functions** → **Run workflow**. Always do step 1b (update the database) before this.

---

## 4. Automatic WhatsApp reminders (1–2 hours, plus Meta's approval time)

These come from **Junctura's own WhatsApp number**, with the therapist's name and number inside, so they work from the Play Store and the App Store, even with the phone off. Meta charges about **$0.009 per reminder** to Lebanese numbers (200 reminders ≈ $1.80), billed to your Meta account.

1. **A phone number for Junctura** that is **not** already on WhatsApp (a new SIM is easiest). Meta also gives a free test number to try first.
2. https://developers.facebook.com → **My Apps → Create App** → type **Business** → add the **WhatsApp** product. It creates a Meta Business account if you have none.
3. WhatsApp → **API Setup**: add the number, verify it by SMS. Note the **Phone number ID**.
4. **WhatsApp Manager → Message templates → Create template:** category **Utility**, name `session_reminder`, language **English**, body exactly:
   ```
   Hello {{1}}, this is a reminder of your appointment {{2}} at {{3}} with {{4}}. To change it, please contact {{5}}. Thank you.
   ```
   Sample values: `Maya`, `tomorrow, Thursday 10 December`, `10:00 AM, Hamra Physio Center`, `Karim Haddad`, `Karim Haddad (70 123 456)`. Submit; approval usually takes minutes to a day.

   **Other languages (optional, any time later).** Each therapist chooses the language of messages to clients. Until a language is approved here, their clients get the English message. To add one: open the `session_reminder` template → **Add language** → paste the body below → submit. When Meta approves it, add its code to the `WHATSAPP_LANGS` secret (step 7). Ask a native speaker to read each one first.

   | Language | Code | Body |
   |---|---|---|
   | French | `fr` | `Bonjour {{1}}, nous vous rappelons votre rendez-vous {{2}} à {{3}} avec {{4}}. Pour le modifier, merci de contacter {{5}}. Merci.` |
   | Arabic | `ar` | `مرحبًا {{1}}، نذكّرك بموعدك {{2}} الساعة {{3}} مع {{4}}. لتغيير الموعد، يُرجى التواصل مع {{5}}. شكرًا لك.` |
   | Spanish | `es` | `Hola {{1}}, le recordamos su cita {{2}} a las {{3}} con {{4}}. Para cambiarla, contacte con {{5}}. Gracias.` |
   | German | `de` | `Hallo {{1}}, wir erinnern Sie an Ihren Termin {{2}} um {{3}} bei {{4}}. Zum Ändern melden Sie sich bitte bei {{5}}. Vielen Dank.` |
   | Portuguese | `pt` | `Olá {{1}}, lembramos a sua consulta {{2}} às {{3}} com {{4}}. Para alterar, contacte {{5}}. Obrigado.` |

   Sample values for the reviewers, in French: `Maya`, `demain, jeudi 10 décembre`, `10:00, Centre Hamra`, `Karim Haddad`, `Karim Haddad (70 123 456)`. In WhatsApp Manager choose "Portuguese (BR)" for Portuguese; if you choose "Portuguese (POR)" instead, write `pt:pt_PT` in the secret.
5. **A permanent token:** Meta Business Settings → **Users → System users → Add** (admin) → **Add assets** → your app, full control → **Generate new token** with permissions `whatsapp_business_messaging` and `whatsapp_business_management`. Copy it.
6. **Add a payment method** in WhatsApp Manager → Settings → Payment.
7. **Supabase → Edge Functions → Secrets:** add
   - `WHATSAPP_TOKEN` (the token) and `WHATSAPP_PHONE_NUMBER_ID` (the ID from step 3);
   - `WHATSAPP_LANGS`: the languages Meta has approved, separated by commas, for example `en` at first and `en,fr,ar` later;
   - `CRON_SECRET`: make up a long password (letters and digits). Only the database's timer knows it, so nobody else can start a sending run. Without it the function refuses every call.
8. **Put the functions on Supabase** if you have not done it in part 3: GitHub → Actions → **Deploy the server functions** → **Run workflow**.
9. **Start the 5-minute timer.** In Supabase → SQL Editor:
   1. Run this once, with the same password as `CRON_SECRET` between the quotes (it is stored encrypted in Supabase Vault):
      ```sql
      select vault.create_secret('YOUR-PASSWORD', 'cron_secret');
      ```
   2. Then copy all of https://github.com/akiki-joseph/Junctura/blob/main/supabase/reminders-cron.sql → paste → Run.
10. **Switch sending on, on the server:** Supabase → Edge Functions → **Secrets** → name `AUTO_REMIND_LIVE`, value `on`. This is the server's master switch: to stop every automatic reminder at once, delete it or set it to `off`.
11. **Tell me it's set up.** Until then the app hides this setting, so nobody turns on reminders that can't be sent yet. I switch it on in the app (one merge).
12. **Try it:** in the app, Settings → Client reminders → tick **Junctura sends them on WhatsApp** → "The evening before". Book a session tomorrow for yourself (your own number as the client) and wait for 8 pm. The session's details then show "WhatsApp sent by Junctura".

**Limits that protect Junctura's WhatsApp number** (built in, nothing to set): an account can send 300 reminders in 30 days and 60 in a day (20 and 10 during the free trial), and one phone number receives at most 3 reminders a day, whoever sends them. Names and places are cut to 40 characters and links are removed.

---

## 5. iPhone / App Store (about 2 hours of clicks, plus Apple's waiting times)

**You do not need a Mac.** GitHub builds the iPhone app on its own Macs: every change runs **Build Junctura for iPhone** (GitHub → Actions), which builds the app and checks it. What is missing is your Apple account: once the four secrets of step 5 are in GitHub, the same run signs the app and sends it to **TestFlight** (Apple's app for trying an app before it is public), from where it goes to the App Store.

Two honest notes:
- The building and checking part runs today and is green. The **signing and sending part has never run**, because it cannot without your Apple account. It follows Apple's instructions, and every build rehearses the pieces that need no account (Xcode accepts the settings and stops exactly where your account is needed). Still, the first real try may stop with a red cross; tell me which step is red and what it says, and I fix it.
- On iPhone there is no phone-calendar sync yet (it can be built later) and no automatic SMS (Apple does not let an app send SMS by itself). Everything else is the same app. Automatic WhatsApp reminders (part 4) work the same, because Junctura's server sends them.

1. **Apple Developer account** ($99 a year). On your iPhone install the **Apple Developer** app → Account → **Enroll Now**, as an **individual**. Or on the web: https://developer.apple.com/programs/enroll/ . Apple checks your identity; allow up to 2 days.
2. **Register the app's identifier.** https://developer.apple.com/account/resources/identifiers/list → the blue **+** → **App IDs** → Continue → **App** → Continue → Description `Junctura`, Bundle ID **Explicit**: `com.junctura.app` → Continue → **Register**. No boxes need ticking.
3. **Create the app in App Store Connect.** https://appstoreconnect.apple.com → **Apps** → **+** → **New App** → Platform **iOS**, Name `Junctura` (if Apple says the name is taken, try `Junctura: Practice Manager`), Primary language English (U.S.), Bundle ID: choose `com.junctura.app`, SKU `junctura`, User Access **Full Access** → **Create**.
4. **A key that lets GitHub sign and upload.** App Store Connect → **Users and Access** → **Integrations** (top) → **App Store Connect API** → **Team Keys** → **+** (the first time Apple asks you to "Request Access"; accept). Name `GitHub`, Access **Admin** (a lower role cannot sign) → **Generate**. Then:
   - copy the **Issuer ID** (the long code above the list),
   - copy the **Key ID** (10 letters and digits, in the list),
   - **Download** the key: a small file named `AuthKey_XXXXXXXXXX.p8`. Apple lets you download it **once**; keep a copy somewhere safe.
5. **Four secrets in GitHub.** GitHub → the Junctura repository → **Settings → Secrets and variables → Actions → New repository secret**, four times:
   | Name | Value |
   |---|---|
   | `APPLE_TEAM_ID` | your Team ID: https://developer.apple.com/account → **Membership details** → Team ID (10 letters and digits) |
   | `ASC_KEY_ID` | the Key ID from step 4 |
   | `ASC_ISSUER_ID` | the Issuer ID from step 4 |
   | `ASC_KEY_P8` | the text inside the `.p8` file: open the file with a text editor (Notepad on Windows, TextEdit on a Mac; on a phone, any "open as text" app), copy **everything**, from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----`, and paste |

   These four stay in GitHub only. Do not send the `.p8` file or its text to anyone, me included.
6. **Subscriptions on iPhone** (Apple rejects an app whose paywall cannot sell, so do this before asking for review):
   1. App Store Connect → **Business**: accept the **Paid Apps** agreement and fill in bank and tax details (Apple pays you through this).
   2. App Store Connect → your app → **Monetization → Subscriptions** → create a group `Junctura Pro` → two subscriptions: product ID `junctura_pro_monthly` (1 month, $14.99) and `junctura_pro_yearly` (1 year, $119.99). For each: set the price (choose Lebanon in the country list and set $9.99 / $79.99 there), add a display name and description (English), and the review screenshot (ask me for it).
   3. RevenueCat → project **Junctura** → **Add app** → **App Store** → bundle ID `com.junctura.app`. RevenueCat asks for an **In-App Purchase key**: App Store Connect → Users and Access → Integrations → **In-App Purchase** → **+** → Generate → download it and upload it to RevenueCat with its Key ID and your Issuer ID.
   4. RevenueCat → **Products** → import the two App Store products → attach both to the entitlement `pro` → **Offerings** → `default` → add the monthly one to the **Monthly** package and the yearly one to the **Annual** package (the same packages the Google Play products are in).
   5. RevenueCat → **API keys** → copy the **App Store public key** (starts with `appl_`) and send it to me. It is public, safe to send. I put it in the app (one merge).
   6. RevenueCat shows a link named **Apple Server Notification URL** on the App Store app's page: copy it into App Store Connect → your app → **App Information → App Store Server Notifications → Production Server URL** (and Sandbox). This is how a refund or a cancellation reaches Junctura quickly.

   The webhook and the secret key from part 3 (steps 5 and 6) serve both stores; nothing more to add in Supabase.
7. **Send the first build to TestFlight.** GitHub → **Actions** → **Build Junctura for iPhone** → **Run workflow** → Run. If step 6 is not finished and you only want to see the app on your own iPhone, tick the box *"Send to TestFlight even though the iPhone subscription key is not in the app yet"*. It takes 20 to 30 minutes, sometimes longer when GitHub's Macs are busy. A green tick on **sign and send to TestFlight** means Apple has the build. If the run turns red without having done anything (GitHub says the job "was not acquired by Runner"), no Mac was free: open the run and tap **Re-run jobs**. After this first time, every merge into `main` that changes the app sends a new build by itself.
8. **Try it on your iPhone.** App Store Connect → your app → **TestFlight**: the build appears after Apple has processed it (5 to 30 minutes; Apple emails you). **Internal Testing → +** → make a group → add yourself. Install the **TestFlight** app on your iPhone, sign in with your Apple ID, and install Junctura from there. Sign in with your Junctura account: the confirmation link in the email opens the app the same way as on Android.
9. **Ask for App Store review** (App Store Connect → your app → the version page). Ask me for the texts and screenshots. You will need:
   - screenshots for the 6.9-inch iPhone, a description, keywords, a support URL (`https://akiki-joseph.github.io/Junctura/`) and the privacy policy URL (`https://akiki-joseph.github.io/Junctura/privacy.html`);
   - **App Privacy** (left menu): data collected = **Contact Info** (name, email address, phone number, physical address), **Health & Fitness** (health), **Financial Info** (other financial info), **User Content** (other user content), **Identifiers** (user ID), **Purchases** (purchase history). For every one: used for **App Functionality**, **linked to the user**, **not** used for tracking. (The app file says the same; the two must match.)
   - the **age rating** questions (no objectionable content; it is a tool for professionals);
   - **App Review Information → Sign-in required**: an email and password of a test account the reviewer can use (make one in the app with a spare email address), and a note: "Practice management for physiotherapists. Account deletion: Settings → Account → Delete my account.";
   - on the version page, under **In-App Purchases and Subscriptions**, add the two subscriptions: the first subscriptions are reviewed together with the app;
   - choose the build (the one from TestFlight) and **Add for Review**. The encryption question is already answered inside the app (it only uses the phone's standard HTTPS).

Apple's menus move from time to time. If a name above is not where I say, tell me what you see.

---

## What each part unlocks

| Done | Then |
|---|---|
| 1 | The night's work is live; your friend keeps everything |
| 2 | Testers can install Junctura from Google Play |
| 3 | The paywall sells Pro and payments reach you through Google |
| 4 | Pro users' clients get WhatsApp reminders automatically |
| 5 | Junctura on your iPhone through TestFlight, then in the App Store |
