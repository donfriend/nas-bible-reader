// Who is calling? Accounts are created and signed in through Supabase Auth (free, and it
// handles confirmation and password-reset emails). The API only checks the signed access
// token that Supabase gives the app, using Supabase's published public keys, so no passwords
// ever reach this API and checking a token costs well under a millisecond.

import { fail } from "./http.js";

let jwks = null, jwksAt = 0;

const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const decode = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

async function keys(env, force) {
  if (!force && jwks && Date.now() - jwksAt < 10 * 60 * 1000) return jwks;
  const res = await fetch(`${issuer(env)}/.well-known/jwks.json`, { cf: { cacheTtl: 600 } });
  if (!res.ok) fail(503, "auth_unavailable", "Sign-in is unavailable right now. Please try again shortly.");
  jwks = (await res.json()).keys || []; jwksAt = Date.now();
  return jwks;
}

const issuer = (env) => env.SUPABASE_URL.replace(/\/+$/, "") + "/auth/v1";

const ALGS = {
  ES256: { import: { name: "ECDSA", namedCurve: "P-256" }, verify: { name: "ECDSA", hash: "SHA-256" } },
  RS256: { import: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, verify: { name: "RSASSA-PKCS1-v1_5" } },
};

export async function verifyToken(env, token) {
  const parts = token.split(".");
  if (parts.length !== 3) fail(401, "bad_token", "Please sign in again.");
  let header, claims;
  try { header = decode(parts[0]); claims = decode(parts[1]); } catch { fail(401, "bad_token", "Please sign in again."); }
  const alg = ALGS[header.alg];
  if (!alg) fail(401, "bad_token", "Please sign in again.");
  let jwk = (await keys(env)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await keys(env, true)).find((k) => k.kid === header.kid);   // keys were rotated
  if (!jwk) fail(401, "bad_token", "Please sign in again.");
  const key = await crypto.subtle.importKey("jwk", jwk, alg.import, false, ["verify"]);
  const ok = await crypto.subtle.verify(alg.verify, key, b64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) fail(401, "bad_token", "Please sign in again.");
  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== "number" || claims.exp < now - 30) fail(401, "token_expired", "Your sign-in has expired. Please sign in again.");
  if (claims.iss !== issuer(env)) fail(401, "bad_token", "Please sign in again.");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes("authenticated") || !claims.sub) fail(401, "bad_token", "Please sign in again.");
  return { id: String(claims.sub), email: claims.email || null, name: (claims.user_metadata && claims.user_metadata.name) || null };
}

export async function requireUser(env, request) {
  if (!env.SUPABASE_URL) fail(503, "accounts_not_set_up", "Accounts aren't switched on yet.");
  const h = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  if (!m) fail(401, "sign_in_required", "Please sign in.");
  const user = await verifyToken(env, m[1]);
  const t = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO users (id, email, name, seq, created_at, seen_at) VALUES (?1, ?2, ?3, 0, ?4, ?4) " +
    "ON CONFLICT (id) DO UPDATE SET email = coalesce(?2, email), name = coalesce(?3, name), seen_at = ?4"
  ).bind(user.id, user.email, user.name, t).run();
  return user;
}

export const _test = { reset() { jwks = null; jwksAt = 0; } };
