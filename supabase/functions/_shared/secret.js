// Compares a secret someone sent with the real one. Both are hashed first and every byte is
// compared, so the time it takes says nothing about how close a guess was.
export async function sameSecret(given, expected) {
  if (!expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, expected].map(x => crypto.subtle.digest('SHA-256', enc.encode(String(x ?? '')))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// The key a function uses to reach the project's own database ('secret') or its sign-in service
// ('publishable'). Supabase hands every function its keys by itself, under two sets of names: the
// new keys as JSON lists (SUPABASE_SECRET_KEYS and SUPABASE_PUBLISHABLE_KEYS, {"default":"sb_secret_…"})
// and the old ones (SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ANON_KEY), which Supabase is retiring. The
// new one is taken when there is one: once the old keys are switched off, the old name may still
// hold a key that no longer works.
export function projectKey(env, kind) {
  const [list, old] = kind === 'secret' ? ['SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'] : ['SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'];
  const usable = v => typeof v === 'string' && v !== '';
  try {
    const keys = JSON.parse(env(list) || 'null');
    if (keys && typeof keys === 'object' && !Array.isArray(keys)) {
      const key = usable(keys.default) ? keys.default : Object.values(keys).find(usable);
      if (key) return key;
    }
  } catch (e) { /* not a list of keys: the old name is used */ }
  return env(old) || '';
}
export const NO_DATABASE_KEY = 'SUPABASE_URL or the database key (SUPABASE_SECRET_KEYS, or the older SUPABASE_SERVICE_ROLE_KEY) is missing';
