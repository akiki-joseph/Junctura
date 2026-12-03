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
update public.profiles set plan = 'pro', pro_until = null
where id = (select id from auth.users where email = 'HIS-EMAIL@example.com');
```
It should say "Success. 1 row" (if it says 0 rows, the email is not the one he signed up with).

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
| Free trial | Everything, 30 days | free |
| Free | Calendar, sessions, payments, notes, one-tap WhatsApp reminders, up to 20 clients | free |
| **Junctura Pro** | Unlimited clients, automatic WhatsApp reminders (300/month), client exercise pages, invoices, receipts and letters | **$14.99/month** or **$119.99/year** |

**Lebanon price:** when you set each base plan's price, Play Console lists every country; change Lebanon to **$9.99/month** and **$79.99/year** (Google shows it in Lebanese pounds; pick the amount closest to those). Everyone else pays the main price.

1. **Play Console → Monetize → Products → Subscriptions → Create subscription:** product ID `junctura_pro`, name "Junctura Pro". Add two **base plans**: `monthly` (auto-renewing, 1 month, $14.99) and `yearly` (auto-renewing, 1 year, $119.99), set the Lebanon prices as above, **Activate**.
2. **RevenueCat** (free until you earn $2,500/month): https://app.revenuecat.com → create project "Junctura" → **Add app** → Google Play → package `com.junctura.app` → follow their guide to connect Play ("service account credentials").
3. In RevenueCat: **Entitlements → New** → identifier `pro`. **Products** → add the two Play base plans and attach them to `pro`. **Offerings** → the `default` offering → add packages **Monthly** and **Annual** with those products.
4. **API keys** → copy the **Google Play public key** (starts with `goog_`) and send it to me. It is public, safe to send. I put it in the app and the paywall starts selling.
5. **Webhook** (so the server knows who paid): RevenueCat → Integrations → **Webhooks** → URL `https://rgodkxfkucymoqqatldc.supabase.co/functions/v1/revenuecat-webhook`, **Authorization header**: make up a long password (for example from a password manager). Put the same password in Supabase → Edge Functions → **Secrets** → name `REVENUECAT_WEBHOOK_AUTH`.

---

## 4. Automatic WhatsApp reminders (1–2 hours, plus Meta's approval time)

These come from **Junctura's own WhatsApp number**, with the therapist's name and number inside, so they work from the Play Store and the App Store, even with the phone off. Meta charges about **$0.009 per reminder** to Lebanese numbers (200 reminders ≈ $1.80), billed to your Meta account.

1. **A phone number for Junctura** that is **not** already on WhatsApp (a new SIM is easiest). Meta also gives a free test number to try first.
2. https://developers.facebook.com → **My Apps → Create App** → type **Business** → add the **WhatsApp** product. It creates a Meta Business account if you have none.
3. WhatsApp → **API Setup**: add the number, verify it by SMS. Note the **Phone number ID**.
4. **WhatsApp Manager → Message templates → Create template:** category **Utility**, name `session_reminder`, language **English**, body exactly:
   ```
   Hello {{1}}, this is a reminder of your physiotherapy session {{2}} at {{3}} with {{4}}. To change it, please contact {{5}}. Thank you.
   ```
   Sample values: `Maya`, `tomorrow, Thursday 10 December`, `10:00 AM at Hamra Physio Center`, `Karim Haddad`, `Karim Haddad on 70 123 456`. Submit; approval usually takes minutes to a day.
5. **A permanent token:** Meta Business Settings → **Users → System users → Add** (admin) → **Add assets** → your app, full control → **Generate new token** with permissions `whatsapp_business_messaging` and `whatsapp_business_management`. Copy it.
6. **Add a payment method** in WhatsApp Manager → Settings → Payment.
7. **Supabase → Edge Functions → Secrets:** add `WHATSAPP_TOKEN` (the token) and `WHATSAPP_PHONE_NUMBER_ID` (the ID from step 3).
8. **Put the functions on Supabase:** Supabase → your avatar → **Account → Access Tokens → Generate new token**, copy it. GitHub → Settings → Secrets and variables → Actions → New repository secret `SUPABASE_ACCESS_TOKEN`. Then GitHub → Actions → **Deploy the server functions** → **Run workflow**.
9. **Start the 5-minute timer:** copy all of https://github.com/akiki-joseph/Junctura/blob/main/supabase/reminders-cron.sql → Supabase SQL Editor → Run.
10. **Tell me it's set up.** Until then the app hides this setting, so nobody turns on reminders that can't be sent yet. I switch it on in the app (one merge).
11. **Try it:** in the app, Settings → Client reminders → tick **Junctura sends them on WhatsApp** → "The evening before". Book a session tomorrow for yourself (your own number as the client) and wait for 8 pm. The session's details then show "WhatsApp sent by Junctura".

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
