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
