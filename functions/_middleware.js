// Ye file har request pe chalti hai. Course pages (index ke alawa .html pages) sirf verify wale ko milte hain.
const SESSION_HOURS = 72;   // go.js wale SESSION_HOURS jaisa hi rakhna
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64u = (bytes) => { const u = new Uint8Array(bytes); let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (str) => { str = str.replace(/-/g, "+").replace(/_/g, "/"); while (str.length % 4) str += "="; const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const hmac = async (secret, data) => { const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return b64u(await crypto.subtle.sign("HMAC", k, enc.encode(data))); };
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const readToken = async (secret, t) => {
  if (!t || !t.includes(".")) return null;
  const [b, s] = t.split(".");
  if (!same(s || "", await hmac(secret, b))) return null;
  try { return JSON.parse(dec.decode(unb64u(b))); } catch { return null; }
};
const getCookie = (req, n) => { const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? m[1] : null; };

export async function onRequest({ request, env, next }) {
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const path = new URL(request.url).pathname;
  const isIndex = path === "/" || path === "/index" || path === "/index.html";
  const last = path.split("/").pop();
  const isPage = !isIndex && !path.startsWith("/api/") && (path.endsWith(".html") || !last.includes("."));
  if (!isPage) return next();                 // index, images, db.json, api sab khule rahenge
  if (!env.TOKEN_SECRET) return next();       // setup adhoora ho to site band na ho
  const p = await readToken(env.TOKEN_SECRET, getCookie(request, "sv_s"));
  if (p && p.k === "s" && Date.now() - p.t < SESSION_HOURS * 3600 * 1000) return next();
  return new Response(null, { status: 302, headers: { Location: "/?v=" + encodeURIComponent(path), "Cache-Control": "no-store" } });
}
