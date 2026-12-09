/* =====================================================================
 * Meniora — servidor de pagos automáticos (Cloudflare Workers, plan gratuito)
 *
 * Qué hace: recibe el número de un pago de PayPal, pregunta a PayPal si es
 * real, está completado, no se ha devuelto y es del importe exacto de un plan.
 * Si todo cuadra, devuelve un código de activación firmado.
 *
 * No guarda ningún dato. El mismo pago siempre da el mismo plan y la misma
 * fecha final, así que el cliente puede recuperar su código cuando quiera.
 *
 * Variables que hay que configurar en Cloudflare (Settings → Variables):
 *   PAYPAL_CLIENT_ID     (texto)   Client ID de la app de PayPal (modo Live)
 *   PAYPAL_SECRET        (secreto) Secret de la app de PayPal
 *   LICENSE_PRIVATE_JWK  (secreto) contenido de slimsmart-clave-privada.json
 *   ALLOWED_ORIGIN       (texto)   https://crissdj22-blip.github.io
 *   PAYPAL_API           (opcional) https://api-m.sandbox.paypal.com para pruebas
 * ===================================================================== */

// Deben coincidir con js/config.js (lo comprueba una prueba automática).
export const PLANS = {
  month:   { days: 30,  price: 2.99 },
  quarter: { days: 90,  price: 6.99 },
  year:    { days: 365, price: 19.99 }
};
export const CURRENCY = "EUR";

const PAYPAL_LIVE = "https://api-m.paypal.com";
const CAPTURE_RE = /^[A-Z0-9]{10,30}$/;

function b64url(bytes) {
  let s = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function isoDate(d) {
  const p = (n) => String(n).padStart(2, "0");
  return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate());
}

/** Último día incluido: fecha del pago + días − 1 (igual que la app). */
export function expiryFrom(createTime, days) {
  const t = new Date(createTime);
  return isoDate(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + days - 1)));
}

/** Mismo formato que js/license.js: SS1.<payload>.<firma ECDSA P-256>. */
export async function signLicense(privateJwk, payload) {
  const key = await crypto.subtle.importKey("jwk", Object.assign({ ext: true }, privateJwk),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode("SS1." + body));
  return "SS1." + body + "." + b64url(sig);
}

/** Qué plan corresponde a un importe exacto (o null). */
export function planForAmount(value, currency, hint) {
  if (currency !== CURRENCY) return null;
  const cents = Math.round(Number(value) * 100);
  if (hint && PLANS[hint] && Math.round(PLANS[hint].price * 100) === cents) return hint;
  return Object.keys(PLANS).find((id) => Math.round(PLANS[id].price * 100) === cents) || null;
}

async function paypalToken(env, fetchFn) {
  const api = env.PAYPAL_API || PAYPAL_LIVE;
  const res = await fetchFn(api + "/v1/oauth2/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + btoa(env.PAYPAL_CLIENT_ID + ":" + env.PAYPAL_SECRET),
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: "grant_type=client_credentials"
  });
  if (!res.ok) throw new Error("paypal_auth");
  return (await res.json()).access_token;
}

/** Lógica principal: número de pago → código de activación. */
export async function licenseForCapture(captureId, env, fetchFn = fetch) {
  if (!CAPTURE_RE.test(captureId || "")) return { status: 400, body: { error: "invalid_id" } };
  if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_SECRET || !env.LICENSE_PRIVATE_JWK) return { status: 503, body: { error: "not_configured" } };

  const token = await paypalToken(env, fetchFn);
  const api = env.PAYPAL_API || PAYPAL_LIVE;
  const res = await fetchFn(api + "/v2/payments/captures/" + captureId, { headers: { Authorization: "Bearer " + token } });
  if (res.status === 404) return { status: 404, body: { error: "not_found" } };
  if (!res.ok) return { status: 502, body: { error: "paypal_error" } };
  const cap = await res.json();

  if (cap.status !== "COMPLETED") return { status: 402, body: { error: "not_completed", paypalStatus: cap.status } };
  const plan = planForAmount(cap.amount && cap.amount.value, cap.amount && cap.amount.currency_code, cap.custom_id);
  if (!plan) return { status: 402, body: { error: "wrong_amount" } };

  const expires = expiryFrom(cap.create_time, PLANS[plan].days);
  const priv = typeof env.LICENSE_PRIVATE_JWK === "string" ? JSON.parse(env.LICENSE_PRIVATE_JWK) : env.LICENSE_PRIVATE_JWK;
  const code = await signLicense(priv, { p: plan, e: expires, i: "pp-" + captureId });
  return { status: 200, body: { code, plan, expires } };
}

function cors(env, req) {
  const origin = req.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : (allowed[0] || "null"),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

export default {
  async fetch(req, env) {
    const headers = Object.assign({ "Content-Type": "application/json; charset=utf-8" }, cors(env, req));
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method === "GET" && url.pathname === "/") {
      return new Response(JSON.stringify({ ok: true, service: "meniora-pagos", configured: !!(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET && env.LICENSE_PRIVATE_JWK) }), { headers });
    }
    if (req.method === "POST" && url.pathname === "/license") {
      try {
        const data = await req.json().catch(() => ({}));
        const out = await licenseForCapture(String(data.captureId || "").trim().toUpperCase(), env);
        return new Response(JSON.stringify(out.body), { status: out.status, headers });
      } catch (e) {
        return new Response(JSON.stringify({ error: "server_error" }), { status: 500, headers });
      }
    }
    return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers });
  }
};
