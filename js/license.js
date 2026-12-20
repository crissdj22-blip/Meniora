/* Meniora — códigos de activación firmados (ECDSA P-256 / SHA-256).
 * Formato: SS1.<payload base64url>.<firma base64url>
 * payload = { p: plan, e: "AAAA-MM-DD" (último día incluido), i: id aleatorio }
 * Funciona en el navegador y en Node 18+ (WebCrypto).
 */
(function (root) {
  const subtle = () => (root.crypto && root.crypto.subtle) || require("node:crypto").webcrypto.subtle;
  const ALG = { name: "ECDSA", namedCurve: "P-256" };
  const SIGN = { name: "ECDSA", hash: "SHA-256" };
  const PREFIX = "SS1";
  const DAY = 86400000;

  function b64url(bytes) {
    let s = "";
    const arr = new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(str) {
    const s = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  const enc = (s) => new TextEncoder().encode(s);
  const dec = (b) => new TextDecoder().decode(b);

  /** Fecha de caducidad estricta: AAAA-MM-DD real de calendario y año razonable. */
  function isValidExpiry(s) {
    if (typeof s !== "string") return false;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }

  function isoDate(d) {
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  /** Fin del último día del plan (23:59:59.999, hora local). */
  function endOf(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
  }

  /** Fecha final para un plan que empieza hoy: start + days - 1. */
  function expiryFor(days, start = new Date()) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days - 1);
    return isoDate(d);
  }

  /** Días que quedan (hoy incluido). 0 o menos = caducado. */
  function daysLeft(expires, now = Date.now()) {
    const end = endOf(expires);
    if (now > end) return 0;
    const today = new Date(now);
    const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    return Math.round((end + 1 - startToday) / DAY);
  }

  async function generateKeyPair() {
    const kp = await subtle().generateKey(ALG, true, ["sign", "verify"]);
    const priv = await subtle().exportKey("jwk", kp.privateKey);
    const pub = await subtle().exportKey("jwk", kp.publicKey);
    return {
      privateJwk: { kty: priv.kty, crv: priv.crv, x: priv.x, y: priv.y, d: priv.d },
      publicJwk: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }
    };
  }

  async function sign(privateJwk, payload) {
    const key = await subtle().importKey("jwk", Object.assign({ ext: true }, privateJwk), ALG, false, ["sign"]);
    const body = b64url(enc(JSON.stringify(payload)));
    const sig = await subtle().sign(SIGN, key, enc(PREFIX + "." + body));
    return PREFIX + "." + body + "." + b64url(sig);
  }

  function randomId() {
    const b = new Uint8Array(6);
    (root.crypto || require("node:crypto").webcrypto).getRandomValues(b);
    return b64url(b);
  }

  /** Crea un código para un plan. */
  async function issue(privateJwk, plan, days, start = new Date()) {
    return sign(privateJwk, { p: plan, e: expiryFor(days, start), i: randomId() });
  }

  /**
   * Verifica un código. Devuelve { ok, plan, expires, id } o { ok:false, reason }.
   * reason: "format" | "signature" | "plan" | "nokey"
   */
  async function verify(publicJwk, code, validPlans) {
    try {
      if (!publicJwk || !publicJwk.x || publicJwk.x === "__X__") return { ok: false, reason: "nokey" };
      const clean = String(code || "").trim().replace(/\s+/g, "");
      const parts = clean.split(".");
      if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: "format" };
      const key = await subtle().importKey("jwk", Object.assign({ ext: true }, publicJwk), ALG, false, ["verify"]);
      const good = await subtle().verify(SIGN, key, unb64url(parts[2]), enc(parts[0] + "." + parts[1]));
      if (!good) return { ok: false, reason: "signature" };
      const payload = JSON.parse(dec(unb64url(parts[1])));
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, reason: "format" };
      if (!isValidExpiry(payload.e)) return { ok: false, reason: "format" };
      if (typeof payload.i !== "string" || !payload.i || payload.i.length > 128) return { ok: false, reason: "format" };
      if (validPlans && !validPlans.includes(payload.p)) return { ok: false, reason: "plan" };
      return { ok: true, plan: payload.p, expires: payload.e, id: payload.i, code: clean };
    } catch (e) {
      return { ok: false, reason: "format" };
    }
  }

  /** Aviso de caducidad: días hasta la fecha final (0 = hoy) y tramo según warnDays,
   *  0 = ya caducó (solo los 14 días siguientes), null = sin aviso. */
  function noticeFor(expires, now = Date.now(), warnDays = [10, 5, 1]) {
    if (!isValidExpiry(expires)) return null;
    const left = daysLeft(expires, now);
    if (left > 0) {
      const days = left - 1; // hoy incluido en daysLeft; «caduca en X días»
      const bands = [...warnDays].sort((a, b) => a - b);
      const band = bands.find((d) => days <= d);
      if (band === undefined) return null;
      return { band, days };
    }
    const [y, m, d] = expires.split("-").map(Number);
    const t = new Date(now);
    const since = Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(y, m - 1, d)) / DAY);
    return since >= 1 && since <= 14 ? { band: 0, days: -since } : null;
  }

  const API = { generateKeyPair, sign, issue, verify, expiryFor, daysLeft, endOf, isoDate, isValidExpiry, noticeFor };
  root.SS_LICENSE = API;
  if (typeof module !== "undefined") module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
