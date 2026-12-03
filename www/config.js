/* Junctura cloud settings.
   The Supabase project URL and its anon (publishable) key are public by design: they ship inside
   every copy of the app. Security comes from the row level security rules in supabase/schema.sql.
   Leave both empty to run the app on this device only, without accounts. */
window.PD_CONFIG = {
  supabaseUrl: 'https://rgodkxfkucymoqqatldc.supabase.co',
  supabaseKey: 'sb_publishable_yoFvTzdS8ERJ6lfBOSUG3w_jbvJpnU2',
  // The website with the page clients open from their exercise link (published from site/)
  siteUrl: 'https://akiki-joseph.github.io/Junctura/',
  // RevenueCat public SDK key for Google Play (starts with goog_). Empty: the paywall shows plans but can't sell yet.
  revenuecatKey: '',
  // true once WhatsApp sending is set up on the server (docs/LAUNCH.md part 4); until then the setting stays hidden
  autoRemindLive: false
};
