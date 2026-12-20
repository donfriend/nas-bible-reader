// Small HTTP helpers shared by every endpoint.

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

const BASE = {
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  ...CORS,
};

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...BASE, ...extra } });
}

export class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export const fail = (status, code, message) => { throw new HttpError(status, code, message); };

export function errorResponse(e) {
  if (e instanceof HttpError) return json({ error: { code: e.code, message: e.message } }, e.status, { "Cache-Control": "no-store" });
  console.error(e && e.stack || e);
  return json({ error: { code: "server_error", message: "Something went wrong. Please try again." } }, 500, { "Cache-Control": "no-store" });
}

export async function readJson(request, maxBytes) {
  const len = +(request.headers.get("Content-Length") || 0);
  if (len > maxBytes) fail(413, "too_large", "That request is too large.");
  const text = await request.text();
  if (text.length > maxBytes) fail(413, "too_large", "That request is too large.");
  try { return JSON.parse(text || "{}"); } catch { fail(400, "bad_json", "The request body isn't valid JSON."); }
}

export function int(value, { min = -Infinity, max = Infinity, fallback = null } = {}) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return NaN;
  return n;
}
