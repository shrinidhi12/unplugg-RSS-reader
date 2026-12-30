// Locks a newsletter so only its reader can open it. The server uses this with the reader's public key when an email
// arrives. The private key stays on the reader's devices.
const enc = new TextEncoder(), dec = new TextDecoder(), EC = { name: 'ECDH', namedCurve: 'P-256' };
export const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const squeeze = async (bytes, S) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new S('deflate-raw'))).arrayBuffer());
export async function newPair() { const k = await crypto.subtle.generateKey(EC, true, ['deriveBits']); return { pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))), priv: await crypto.subtle.exportKey('jwk', k.privateKey) }; }
export const readPub = t => crypto.subtle.importKey('raw', unb64(t), EC, false, []);
async function lock(priv, pub, once, use) {
  const raw = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: once, info: enc.encode('unplugg-feeds letter') }, raw, { name: 'AES-GCM', length: 256 }, false, [use]);
}
export async function sealFor(pub, doc) {
  const k = await crypto.subtle.generateKey(EC, true, ['deriveBits']), mine = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)), iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lock(k.privateKey, await readPub(pub), mine, 'encrypt'), await squeeze(enc.encode(JSON.stringify(doc)), CompressionStream)));
  const all = new Uint8Array(77 + body.length); all.set(mine); all.set(iv, 65); all.set(body, 77); return b64(all);
}
export async function openLetter(priv, text) {
  const a = unb64(text), mine = a.slice(0, 65), key = await crypto.subtle.importKey('jwk', priv, EC, false, ['deriveBits']);
  return JSON.parse(dec.decode(await squeeze(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(65, 77) }, await lock(key, await readPub(b64(mine)), mine, 'decrypt'), a.slice(77))), DecompressionStream)));
}
