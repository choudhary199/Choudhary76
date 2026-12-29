// ===== SIRF YAHAN BADLO =====
const SITE_NAME = "Choudhary Mehfil";
const MIN_SECONDS = 40;      // itne second se pehle verify poora ho to fail (bypass bot ko rokta hai)
const EXPIRY_MINUTES = 15;   // verify link kitni der chalega
const SESSION_HOURS = 72;    // ek verify ke baad saari batches kitne ghante khuli rahengi
// ============================

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64u = (bytes) => { const u = new Uint8Array(bytes); let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (str) => { str = str.replace(/-/g, "+").replace(/_/g, "/"); while (str.length % 4) str += "="; const bin = atob(str); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const hmac = async (secret, data) => { const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); return b64u(await crypto.subtle.sign("HMAC", k, enc.encode(data))); };
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const makeToken = async (secret, p) => { const b = b64u(enc.encode(JSON.stringify(p))); return b + "." + (await hmac(secret, b)); };
const readToken = async (secret, t) => {
  if (!t || !t.includes(".")) return null;
  const [b, s] = t.split(".");
  if (!same(s || "", await hmac(secret, b))) return null;
  try { return JSON.parse(dec.decode(unb64u(b))); } catch { return null; }
};
const rand = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");
const getCookie = (req, n) => { const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? m[1] : null; };
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
const json = (obj, status = 200, extra) => { const h = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" }); if (extra) extra.forEach(([k, v]) => h.append(k, v)); return new Response(JSON.stringify(obj), { status, headers: h }); };
const html = (body, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(SITE_NAME)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0a09;color:#fdfcfb;font-family:system-ui,sans-serif;padding:16px}
.c{max-width:420px;width:100%;background:#1a1614;border:1px solid #362e28;border-radius:20px;padding:28px;text-align:center;word-break:break-word}
p{color:#c8c0b8}a{display:block;margin-top:18px;padding:15px;border-radius:14px;color:#1a1206;text-decoration:none;font-weight:800;background:linear-gradient(180deg,#fbbf24,#f59e0b)}</style></head><body><div class="c">${body}</div></body></html>`;
// sirf site ke andar ka seedha page (jaise /rwa.html). /api, index aur bahari link allow nahi.
const okPath = (p) => typeof p === "string" && /^\/[A-Za-z0-9._~-]+$/.test(p) && !p.startsWith("/api") && p !== "/index.html";

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const a = url.searchParams.get("a");
  const SECRET = env.TOKEN_SECRET;
  if (!SECRET) return json({ error: "TOKEN_SECRET Cloudflare me nahi daala" }, 500);
  const hasSession = async () => {
    const p = await readToken(SECRET, getCookie(request, "sv_s"));
    return !!(p && p.k === "s" && Date.now() - p.t < SESSION_HOURS * 3600 * 1000);
  };

  if (a === "status") return json({ unlocked: await hasSession() });

  // Step 1: verify shuru (arolinks ka link banao)
  if (a === "start") {
    if (!env.AROLINKS_API_KEY) return json({ error: "AROLINKS_API_KEY Cloudflare me nahi daala" }, 500);
    const p = url.searchParams.get("p");
    const nonce = rand(16);
    const token = await makeToken(SECRET, { k: "v", n: nonce, t: Date.now(), p: okPath(p) ? p : "" });
    const dest = `${url.origin}/api/go?a=verify&t=${token}`;
    const ck = [["Set-Cookie", `sv_n=${nonce}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${EXPIRY_MINUTES * 60}`]];
    try {
      const r = await fetch(`https://arolinks.com/api?api=${env.AROLINKS_API_KEY}&url=${encodeURIComponent(dest)}`);
      const text = await r.text();
      let d = {}; try { d = JSON.parse(text); } catch {}
      const short = d.shortenedUrl || d.shortenedurl || d.short_url;
      if (!short) return json({ error: "Arolinks se link nahi bana: " + text.slice(0, 150) }, 502);
      return json({ url: short }, 200, ck);
    } catch (e) { return json({ error: "Arolinks error: " + e }, 502); }
  }

  // Step 2: verify poora hua -> saari batches ka pass (cookie) milega, aur seedha wahi course khulega
  if (a === "verify") {
    const fail = (m) => html(page(`<h1>⛔ Verification fail</h1><p>${m}</p><a href="/">Dobara try karo</a>`), 403);
    const p = await readToken(SECRET, url.searchParams.get("t"));
    if (!p || p.k !== "v") return fail("Link galat hai.");
    const age = (Date.now() - p.t) / 1000;
    if (age > EXPIRY_MINUTES * 60) return fail("Link expire ho gaya.");
    if (age < MIN_SECONDS) return fail("Verification poora nahi kiya. Poora page dekhkar hi aage badho.");
    if (getCookie(request, "sv_n") !== p.n) return fail("Ye link isi browser me shuru nahi hua tha. Site par jaakar dobara Continue dabao.");
    const sess = await makeToken(SECRET, { k: "s", t: Date.now() });
    const h = new Headers({ Location: okPath(p.p) ? p.p : "/", "Cache-Control": "no-store" });
    h.append("Set-Cookie", `sv_s=${sess}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_HOURS * 3600}`);
    h.append("Set-Cookie", "sv_n=; Path=/; Max-Age=0");
    return new Response(null, { status: 302, headers: h });
  }

  return json({ error: "Not found" }, 404);
}
