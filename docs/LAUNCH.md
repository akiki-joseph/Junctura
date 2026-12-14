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
| 1 | What is live today, and bringing this work live | 15 minutes | none |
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
- **Everything is free for everyone.** Until a store key is put in the app (part 4), nothing is sold and nobody
  is limited: every feature is open to every account.

**Not live yet**: Google Play (part 3), paying for Pro (part 4), automatic WhatsApp reminders (part 5),
iPhone (part 6).

### Bringing this work live (15 minutes)

**a. Merge.** Open https://github.com/akiki-joseph/Junctura/compare/main...claude/worldwide → **Create pull
request** → **Merge pull request** → **Confirm merge**. About 5 to 8 minutes later a new build is in
**Releases**, and the website updates by itself.

**b. Update the database.** Do this right after merging.
1. Open https://github.com/akiki-joseph/Junctura/blob/main/supabase/schema.sql and tap the copy button (two
   squares) above the code.
2. Supabase → **SQL Editor** → **+ New query** → paste → **Run**. It should say "Success". The file is written
   to be run again and again safely; it never deletes data.

**c. Your friend keeps Pro for free.** In the same SQL Editor, run this with the email of his account:
```sql
select public.give_pro('HIS-EMAIL@example.com');
```
It answers "Pro given to …, with no end date." (If it answers "No account uses the email …", that is not the
email he signed up with.) Pro given this way is marked as a gift: nothing the stores send can change or end
it. To give Pro until a date instead: `select public.give_pro('SOMEONE@example.com', '2027-12-31');`

**d. Install the new build on a spare phone first** and check four things before your friend updates: the app
opens and syncs; sign out and sign in again; **Settings → Privacy → Set PIN**, close the app, reopen, unlock;
send yourself an exercise program and open the link.

**e. Two things I need from you, to finish the privacy policy.** They are not secret; send me both:
- **Where the database is.** Supabase → **Project Settings** (the cog) → **General** → **Region**. The policy
  should name it. For a worldwide launch a European region is the easiest to explain to European users; if
  yours is elsewhere, tell me and we decide together whether to move it before real users arrive.
- **Which company sends the account emails.** Supabase → **Authentication** → **Emails** → **SMTP Settings**:
  the "Host" line (or "not enabled", which means Supabase sends them itself).

**f. Have a lawyer read the three website pages once** (privacy, terms, delete account) before the stores open.
They are written carefully, but I am not a lawyer. Questions worth asking: the company question in part 2;
whether you need a representative in the EU or the UK once you have users there; and what a "Business
Associate Agreement" would take if you want US clinics (until then, the pages tell US practices covered by
HIPAA not to store patient data, and I suggest leaving the United States out of the countries in parts 3 and 6).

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
     a regulated medical device and gives no medical advice.
   - **Financial features:** none. **Government app:** no. **News app:** no.
   - **Account deletion** (inside Data safety): `https://akiki-joseph.github.io/Junctura/delete-account.html`
7. **Store listing** (**Grow users** → **Store presence** → **Main store listing**): category **Medical**; the
   icon is `icons/play-store-512.png` from the repository (open it on GitHub → **Download**). Ask me for the
   short description, the full description and the screenshots; I write and make them.
8. **Countries** (**Production** → **Countries / regions**): choose them on purpose. I suggest starting without
   the United States (see part 1f).
9. **Closed test, only if your account is a personal one.** **Testing** → **Closed testing** → **Create
   track** → upload the same `Junctura.aab` → add at least **12 testers** (their Gmail addresses) who keep it
   installed for **14 days**. Then **Dashboard** shows **Apply for production**. An organisation account skips
   this: after your own testing, go straight to step 10.
10. **Go public.** **Production** → **Create new release** → upload the newest `Junctura.aab` → **Send for
    review**. Do this only after part 4 is finished and tested, so the app can sell from its first day.

**The review account (used again for Apple in part 6).** Reviewers cannot confirm an email, so make one that
is already confirmed: Supabase → **Authentication** → **Users** → **Add user** → **Create new user** → an email
you own (for example a spare Gmail) and a password → tick **Auto Confirm User** → **Create user**. Then sign in
to the app with it once and tap **Settings** → **Sample data** → **Load sample data**, so the reviewer sees a full practice with
made-up clients. Never put real patients in this account.

**Data safety answers** (they match the privacy policy; if one changes, both must change):

| Question | Answer |
|---|---|
| Does the app collect or share user data? | Yes, collects |
| Is all data encrypted in transit? | Yes |
| Can users ask for their data to be deleted? | Yes, with the account deletion address above |
| Is data shared with other companies? | No. (The companies in the privacy policy only process it for Junctura, which Google does not count as sharing.) |
| **Personal info** → Name, Email address, User IDs | Collected · required · for *App functionality* and *Account management* |
| **Personal info** → Address, Phone number | Collected · optional · for *App functionality* (these are the clients' details the professional enters) |
| **Health and fitness** → Health info | Collected · optional · *App functionality* (entered by the professional about their clients) |
| **Financial info** → Purchase history | Collected · optional · *App functionality* (the Pro subscription) |
| **Financial info** → Other financial info | Collected · optional · *App functionality* (payments and expenses the professional records) |
| **App activity** → Other user-generated content | Collected · optional · *App functionality* (notes, signatures, exercise programs) |
| **Calendar** → Calendar events | Not collected (the calendar is read and written on the phone only, if the user turns that on) |
| Location, Contacts, Photos and videos, Audio, Messages, Web browsing, Device IDs | Not collected |
| For every collected type: "processed ephemerally"? | No |

The version people see on Google Play and the App Store is the `"version"` line in `package.json`, now
**1.0.0**. Tell me "make it 1.1.0" when a release deserves a new number; the build number goes up by itself.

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
4. **Product catalog** → **Entitlements** → **New** → identifier exactly `pro`.
5. **Products** → **New** → import the Google Play base plans (`junctura_pro:monthly`, `junctura_pro:yearly`)
   and the two App Store products. Attach all four to the entitlement `pro`.
6. **Offerings** → the `default` offering → package **Monthly**: the two monthly products; package
   **Annual**: the two yearly products. The app shows only these two packages.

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
   **Deploy the server functions** → **Run workflow**. (Later changes go up by themselves when you merge.)
   The database must be up to date first (part 1b).
5. **Check it answers.** RevenueCat → the webhook → **Send test event**: it should show a green "200". A red
   "401" means the two passwords differ.

### 4.5 The two public keys
RevenueCat → **API keys** → **Public app-specific API keys**. **Send me both**; they are public and safe to send:
- the **Google Play** key, which starts with `goog_`;
- the **App Store** key, which starts with `appl_`.

I put them in the app (`www/config.js`: `revenuecatKey` and `revenuecatKeyIos`), you merge, and the next build
can sell. Know what changes with that build:
- In the **Google Play** and **iPhone** versions the paywall sells Pro at the store's own prices.
- Accounts whose 30-day trial is over get the **Free plan's limits** (20 clients; no invoices, exercise pages
  or automatic reminders). Until that build, and in copies not yet updated, everything stays open.
- The **directly installed Android app** (your friend's) cannot sell. With the Google key in, it applies the
  same limits to accounts whose trial is over and tells them Pro is sold in the Google Play version. Your
  friend is not affected: Pro given by hand (part 1c) has no end.
- A key for one store changes nothing on the other: the iPhone app sells only with the `appl_` key.

### 4.6 Test purchases (do all of this before opening to the public)
**Google Play.** Play Console → **Settings** → **License testing** → add your Gmail address (purchases are then
free and renew every few minutes). Install the app from your internal test link with the new build.
**iPhone.** Install the new build from TestFlight (part 6); purchases made in a TestFlight build are free
test purchases and renew every few minutes.

On each phone, with an account whose trial is over (or a fresh one: the trial shows a **See Pro** button):
1. **Settings → Account → See Pro** (or **Upgrade**): the paywall shows the store's own prices and a "Save"
   badge on the yearly plan.
2. Buy the monthly plan. Within seconds **Settings → Account** says **Junctura Pro** with "Renews on …".
3. Supabase → **Table Editor** → **profiles** → your row: `plan` = `pro`, `pro_source` = `store`, `store` =
   `play` or `app_store`.
4. **Manage subscription** opens the store's subscriptions page.
5. Close the app completely and reopen it: still Pro.
6. Sign in with the same account on the other kind of phone: Pro is there too, and it says the subscription
   is managed on the device where you subscribed.
7. Cancel in the store, wait for the test period to end (a few minutes): the account goes back to Free, and
   your clients and notes are all still there.
8. On a phone where the app was reinstalled: paywall → **Restore purchases** brings Pro back.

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

1. **A phone number for Junctura** that is **not** already on WhatsApp (a new SIM is easiest). Meta also gives
   a free test number to try first.
2. https://developers.facebook.com → **My Apps** → **Create App** → type **Business** → add the **WhatsApp**
   product. It creates a Meta Business account if you have none. (Meta may ask to verify the business; with
   a company from part 2 this is easier.)
3. **WhatsApp** → **API Setup**: add the number, verify it by SMS. Note the **Phone number ID**.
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
   | Spanish | `es` | `Hola {{1}}, le recordamos su cita {{2}} a las {{3}} con {{4}}. Para cambiarla, contacte con {{5}}. Gracias.` |
   | German | `de` | `Hallo {{1}}, wir erinnern Sie an Ihren Termin {{2}} um {{3}} bei {{4}}. Zum Ändern melden Sie sich bitte bei {{5}}. Vielen Dank.` |
   | Portuguese | `pt` | `Olá {{1}}, lembramos a sua consulta {{2}} às {{3}} com {{4}}. Para alterar, contacte {{5}}. Obrigado.` |

   Sample values for the reviewers, in French: `Maya`, `demain, jeudi 10 décembre`, `10:00, Centre Hamra`,
   `Karim Haddad`, `Karim Haddad (70 123 456)`. In WhatsApp Manager choose "Portuguese (BR)" for Portuguese;
   if you choose "Portuguese (POR)" instead, write `pt:pt_PT` in the secret.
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
    session's details then show "WhatsApp sent by Junctura".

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
  itself). Everything else is the same app, and automatic WhatsApp reminders (part 5) work the same.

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
   time, every merge into `main` that changes the app sends a new build by itself.
7. **Try it on your iPhone.** App Store Connect → your app → **TestFlight**: the build appears after Apple
   has processed it (5 to 30 minutes; Apple emails you). **Internal Testing** → **+** → make a group → add
   yourself. Install the **TestFlight** app on your iPhone, sign in with your Apple ID, and install Junctura
   from there. Sign in with your Junctura account; the confirmation link in the email opens the app as on
   Android. Then do the test purchases of part 4.6.
8. **The App Review pack.** App Store Connect → your app → the version page (**1.0 Prepare for Submission**).
   Fill it in like this.
   - **Screenshots:** only the **6.9-inch iPhone** set is needed (the app is iPhone only, so no iPad set).
     Ask me for them; I make these six from the app itself: Today, a client's file, the calendar, the
     exercise library, a client's exercise page, the Money screen.
   - **Description, keywords, promotional text:** ask me for them. The description must end with these two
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
     identity: Yes**; **used for tracking: No**.

     | Section | Tick |
     |---|---|
     | Contact Info | Name · Email Address · Phone Number · Physical Address |
     | Health & Fitness | Health |
     | Financial Info | Other Financial Info |
     | User Content | Other User Content |
     | Identifiers | User ID |
     | Purchases | Purchase History |

     The file inside the app (`native/ios/PrivacyInfo.xcprivacy`) says the same; the two must match.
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
     medical device, and does not use HealthKit.

     SIGN IN: use the demo account above. It is already confirmed and holds sample data only
     (invented clients).

     SUBSCRIPTION (Junctura Pro, monthly and yearly, one subscription group): open
     Settings > Account > "See Pro" (or "Upgrade"). The paywall shows the price and period of each
     plan, the auto-renewal terms, Restore purchases, and links to the Terms of use and Privacy policy.
     Features that need Pro: more than 20 clients, client exercise pages, invoices and letters,
     automatic WhatsApp reminders.

     ACCOUNT DELETION: Settings > Account > Delete my account.

     OTHER APPS: the Call, WhatsApp and Email buttons hand over to those apps; Junctura itself sends
     nothing from the phone. Exercise links open a web page for the therapist's client
     (https://akiki-joseph.github.io/Junctura/p/); clients do not need the app or an account.

     PERMISSIONS: notifications only (reminders of the user's own sessions). No tracking, no ads,
     no analytics.

     DATA: records are entered by the professional about their own clients and stored in the
     professional's private account. Privacy policy:
     https://akiki-joseph.github.io/Junctura/privacy.html
     ```
   - **Availability** (left menu → **Pricing and Availability**): price **Free**; choose the countries on
     purpose, as in part 3 step 8.
9. **Add for Review** → **Submit**. Apple usually answers in one to three days. If it rejects, send me the
   whole message; most rejections are answered with a short reply or a small change.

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
| `autoRemindLive` | Shows the automatic-reminders setting in the app | part 5 step 10 |

---

## What each part unlocks

| Done | Then |
|---|---|
| 1 | This work is live for your friend; the website speaks six languages |
| 2 | You know which kind of account to open, and the company is on its way |
| 3 | Testers can install Junctura from Google Play |
| 4 | The paywall sells Pro in both stores and the money reaches you |
| 5 | Pro users' clients get WhatsApp reminders automatically |
| 6 | Junctura on your iPhone through TestFlight, then in the App Store |
| 7 | Client links show your own address |
