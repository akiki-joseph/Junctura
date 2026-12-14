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
7. **Store listing:** short description, full description, icon (`icons/xxxhdpi.png` scaled to 512×512 works), screenshots. Ask me and I will write the texts and make the screenshots.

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

## 5. iPhone / App Store (later)

The app is ready for it in code, but Apple needs: an **Apple Developer account** ($99 a year) and a Mac to sign the app (or a cloud Mac; GitHub has them). The automatic WhatsApp reminders and subscriptions work the same on iPhone. The phone-calendar sync and automatic SMS are Android-only for now. When you are ready, tell me and I will set up the iPhone build.

---

## What each part unlocks

| Done | Then |
|---|---|
| 1 | The night's work is live; your friend keeps everything |
| 2 | Testers can install Junctura from Google Play |
| 3 | The paywall sells Pro and payments reach you through Google |
| 4 | Pro users' clients get WhatsApp reminders automatically |
| 5 | Junctura on iPhone |
