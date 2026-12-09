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
 *   ALLOWED_ORIGIN       (texto)   https://crissdj22-blip.github.io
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

/** Qué plan es un precio de Stripe: por su clave de búsqueda o por su importe exacto en euros. */
export function planForPrice(price) {
  if (!price) return null;
  if (price.lookup_key && LOOKUP[price.lookup_key]) return LOOKUP[price.lookup_key];
  if (String(price.currency || "").toUpperCase() !== CURRENCY) return null;
  return Object.keys(PLANS).find((id) => Math.round(PLANS[id].price * 100) === price.unit_amount) || null;
}

/** Lógica principal: identificador de compra de Stripe → código de activación. */
export async function licenseForSession(sessionId, env, fetchFn = fetch) {
  if (!SESSION_RE.test(sessionId || "")) return { status: 400, body: { error: "invalid_id" } };
  if (!env.STRIPE_SECRET_KEY || !env.LICENSE_PRIVATE_JWK) return { status: 503, body: { error: "not_configured" } };

  const url = STRIPE_API + "/v1/checkout/sessions/" + sessionId +
    "?expand[]=line_items&expand[]=payment_intent.latest_charge";
  const res = await fetchFn(url, { headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY } });
  if (res.status === 404) return { status: 404, body: { error: "not_found" } };
  if (!res.ok) return { status: 502, body: { error: "stripe_error" } };
  const s = await res.json();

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

  const expires = expiryFrom(s.created * 1000, PLANS[plan].days);
  const priv = typeof env.LICENSE_PRIVATE_JWK === "string" ? JSON.parse(env.LICENSE_PRIVATE_JWK) : env.LICENSE_PRIVATE_JWK;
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
        const out = await licenseForSession(String(data.sessionId || "").trim(), env);
        return new Response(JSON.stringify(out.body), { status: out.status, headers });
      } catch (e) {
        return new Response(JSON.stringify({ error: "server_error" }), { status: 500, headers });
      }
    }
    return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers });
  }
};
