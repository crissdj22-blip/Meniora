/* =====================================================================
 * Meniora — servidor de pagos automáticos con Stripe
 * (Cloudflare Workers, plan gratuito)
 *
 * Qué hace: cuando un cliente paga con un enlace de pago de Stripe, Stripe lo
 * devuelve a la app con el identificador de su compra (cs_live_…). La app se
 * lo manda a este servidor, que pregunta a Stripe si esa compra es real, está
 * pagada, no se ha devuelto y es de un plan. Si todo cuadra, devuelve un
 * código de activación firmado y la app se activa sola.
 *
 * No guarda ningún dato. La misma compra siempre da el mismo plan y la misma
 * fecha final, así que se puede pedir el código otra vez sin problema.
 *
 * Variables que hay que configurar en Cloudflare (Settings → Variables):
 *   STRIPE_SECRET_KEY    (secreto) clave restringida de Stripe (rk_live_…) de solo
 *                                  lectura: Checkout Sessions, PaymentIntents, Charges
 *   LICENSE_PRIVATE_JWK  (secreto) contenido de slimsmart-clave-privada.json
 *   ALLOWED_ORIGIN       (texto)   https://meniora.es,https://crissdj22-blip.github.io
 * ===================================================================== */

// Deben coincidir con js/config.js (lo comprueba una prueba automática).
export const PLANS = {
  month:   { days: 30,  price: 2.99 },
  quarter: { days: 90,  price: 6.99 },
  year:    { days: 365, price: 19.99 }
};
export const CURRENCY = "EUR";

// Claves de búsqueda opcionales de los precios en Stripe.
const LOOKUP = { meniora_month: "month", meniora_quarter: "quarter", meniora_year: "year" };
const STRIPE_API = "https://api.stripe.com";
export const SESSION_RE = /^cs_(live|test)_[A-Za-z0-9]{10,200}$/;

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

const cents = (plan) => Math.round(PLANS[plan].price * 100);

/**
 * Qué plan es un precio de Stripe. Criterio (documentado en AUTOMATIZAR-PAGOS.md):
 *  - La moneda del precio debe ser EUR, siempre.
 *  - Si el precio tiene lookup_key, debe ser uno conocido de Meniora Y su
 *    unit_amount debe ser exactamente el precio de ese plan. Un lookup_key
 *    desconocido (otro producto) o con importe distinto se rechaza.
 *  - Sin lookup_key, solo vale el importe exacto de un plan en EUR; además la
 *    sesión debe haber cobrado exactamente ese importe (amount_total), así que
 *    cupones/descuentos que bajen el total nunca emiten licencia.
 * Riesgo residual aceptado: otro producto sin lookup_key, en EUR y con el mismo
 * importe exacto, pasaría. Para cerrarlo del todo, pon lookup_key a los precios
 * de Meniora (meniora_month/quarter/year) y, si creas otros productos, dales
 * siempre lookup_key propio: esos se rechazarán.
 */
export function planForPrice(price) {
  if (!price) return null;
  if (String(price.currency || "").toUpperCase() !== CURRENCY) return null;
  if (price.lookup_key) {
    const plan = LOOKUP[price.lookup_key];
    if (!plan) return null;
    return price.unit_amount === cents(plan) ? plan : null;
  }
  return Object.keys(PLANS).find((id) => cents(id) === price.unit_amount) || null;
}

/** Registra el fallo de Stripe para diagnóstico: solo status y código/tipo del
 *  error. Nunca la clave, nunca el sessionId completo, nunca datos del cliente. */
async function logStripeError(res) {
  let code = "", type = "";
  try {
    const data = await res.clone().json();
    if (data && data.error) { code = String(data.error.code || ""); type = String(data.error.type || ""); }
  } catch (e) { /* cuerpo no JSON: se registra solo el status */ }
  console.error("meniora-pagos: Stripe respondió " + res.status +
    (code ? " code=" + code : "") + (type ? " type=" + type : ""));
}

function unb64url(str) {
  const s = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Verifica un código actual con la clave pública derivada de la privada.
 *  Devuelve { plan, expires, id } o null. Nunca acepta una fecha sin firmar. */
export async function verifyCurrentCode(privateJwk, code) {
  try {
    const clean = String(code || "").trim().replace(/\s+/g, "");
    const parts = clean.split(".");
    if (parts.length !== 3 || parts[0] !== "SS1" || clean.length > 4096) return null;
    const pub = { kty: privateJwk.kty, crv: privateJwk.crv, x: privateJwk.x, y: privateJwk.y, ext: true };
    const key = await crypto.subtle.importKey("jwk", pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key,
      unb64url(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
    if (!good) return null;
    const payload = JSON.parse(new TextDecoder().decode(unb64url(parts[1])));
    if (!payload || !PLANS[payload.p] || typeof payload.i !== "string" || !payload.i) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.e || "")) return null;
    return { plan: payload.p, expires: payload.e, id: payload.i };
  } catch (e) { return null; }
}

/** Lógica principal: identificador de compra de Stripe → código de activación.
 *  Si llega el código Premium actual (firmado) y aún no ha caducado, los días
 *  nuevos se suman desde su fecha final: renovar pronto no pierde días.
 *  Tope anti-abuso: solo suma si la caducidad actual cae dentro de los 31 días
 *  siguientes al pago y no es el código de esta misma compra, para que
 *  reenviar la misma compra no pueda encadenar extensiones. */
export async function licenseForSession(sessionId, env, fetchFn = fetch, currentCode = "") {
  if (!SESSION_RE.test(sessionId || "")) return { status: 400, body: { error: "invalid_id" } };
  if (!env.STRIPE_SECRET_KEY || !env.LICENSE_PRIVATE_JWK) return { status: 503, body: { error: "not_configured" } };

  const url = STRIPE_API + "/v1/checkout/sessions/" + sessionId +
    "?expand[]=line_items&expand[]=payment_intent.latest_charge";
  let res;
  try {
    res = await fetchFn(url, { headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY } });
  } catch (e) {
    console.error("meniora-pagos: no se pudo contactar con Stripe (" + (e && e.name ? e.name : "error") + ")");
    return { status: 502, body: { error: "stripe_error" } };
  }
  if (!res.ok) {
    await logStripeError(res);
    if (res.status === 404) return { status: 404, body: { error: "not_found" } };
    return { status: 502, body: { error: "stripe_error" } };
  }
  const s = await res.json().catch(() => null);
  if (!s || typeof s !== "object") {
    console.error("meniora-pagos: respuesta de Stripe no válida (status " + res.status + ")");
    return { status: 502, body: { error: "stripe_error" } };
  }

  if (s.mode !== "payment" || s.status !== "complete" || s.payment_status !== "paid") {
    return { status: 402, body: { error: "not_completed" } };
  }
  const charge = s.payment_intent && s.payment_intent.latest_charge;
  if (charge && typeof charge === "object" && (charge.refunded || charge.amount_refunded > 0 || charge.disputed)) {
    return { status: 402, body: { error: "refunded" } };
  }
  const items = (s.line_items && s.line_items.data) || [];
  const plan = items.length === 1 && items[0].quantity === 1 ? planForPrice(items[0].price) : null;
  if (!plan) return { status: 402, body: { error: "wrong_amount" } };
  // Importe REALMENTE cobrado: moneda EUR y total exacto del plan en céntimos.
  // Un cupón del 100 %, un descuento o un total distinto nunca emiten licencia.
  if (String(s.currency || "").toUpperCase() !== CURRENCY || s.amount_total !== cents(plan)) {
    return { status: 402, body: { error: "wrong_amount" } };
  }
  if (typeof s.created !== "number" || !Number.isFinite(s.created)) {
    return { status: 402, body: { error: "wrong_amount" } };
  }

  const priv = typeof env.LICENSE_PRIVATE_JWK === "string" ? JSON.parse(env.LICENSE_PRIVATE_JWK) : env.LICENSE_PRIVATE_JWK;
  let expires = expiryFrom(s.created * 1000, PLANS[plan].days);
  const current = currentCode ? await verifyCurrentCode(priv, currentCode) : null;
  if (current && current.id !== "st-" + sessionId.slice(-16)) {
    const payDay = expiryFrom(s.created * 1000, 1); // día del pago
    const cap = expiryFrom(s.created * 1000, 32);   // pago + 31 días
    if (current.expires > payDay && current.expires <= cap) {
      const [y, m, d] = current.expires.split("-").map(Number);
      expires = isoDate(new Date(Date.UTC(y, m - 1, d + PLANS[plan].days)));
    }
  }
  const code = await signLicense(priv, { p: plan, e: expires, i: "st-" + sessionId.slice(-16) });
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
      return new Response(JSON.stringify({ ok: true, service: "meniora-pagos", configured: !!(env.STRIPE_SECRET_KEY && env.LICENSE_PRIVATE_JWK) }), { headers });
    }
    if (req.method === "POST" && url.pathname === "/license") {
      try {
        const data = await req.json().catch(() => ({}));
        const out = await licenseForSession(String(data.sessionId || "").trim(), env, fetch, String(data.currentCode || ""));
        return new Response(JSON.stringify(out.body), { status: out.status, headers });
      } catch (e) {
        return new Response(JSON.stringify({ error: "server_error" }), { status: 500, headers });
      }
    }
    return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers });
  }
};
