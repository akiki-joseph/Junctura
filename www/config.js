/* Junctura cloud settings.
   The Supabase project URL and its anon (publishable) key are public by design: they ship inside
   every copy of the app. Security comes from the row level security rules in supabase/schema.sql.
   Leave both empty to run the app on this device only, without accounts. */
window.PD_CONFIG = {
  supabaseUrl: 'https://rgodkxfkucymoqqatldc.supabase.co',
  supabaseKey: 'sb_publishable_yoFvTzdS8ERJ6lfBOSUG3w_jbvJpnU2',
  // The website with the page clients open from their exercise link (published from site/)
  siteUrl: 'https://akiki-joseph.github.io/Junctura/',
  // RevenueCat public SDK keys, one per store: Google Play (starts with goog_) and the App Store (starts with appl_).
  // While the key for a kind of phone is empty, nothing is sold there and nobody is limited: every feature stays open.
  // The day a key is added, the Free plan's limits start for accounts whose trial is over.
  revenuecatKey: '',
  revenuecatKeyIos: '',
  // The entitlement's name in RevenueCat. The server uses the same one (secret REVENUECAT_ENTITLEMENT, default pro).
  revenuecatEntitlement: 'pro',
  // true once WhatsApp sending is set up on the server (docs/LAUNCH.md part 4); until then the setting stays hidden
  autoRemindLive: false
};
