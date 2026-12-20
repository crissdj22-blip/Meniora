// Pruebas del servidor de pagos automáticos (Stripe simulado).
const test = require("node:test");
const assert = require("node:assert");
const L = require("../js/license.js");
const CFG = require("../js/config.js");

let W, keys;
test.before(async () => {
  W = await import("../worker/meniora-pagos.mjs");
  keys = await L.generateKeyPair();
});

const SID = "cs_live_a1B2c3D4e5F6g7H8i9J0kLmNoPqRsTuVwXyZ";
function env() {
  return { STRIPE_SECRET_KEY: "rk_live_x", LICENSE_PRIVATE_JWK: JSON.stringify(keys.privateJwk), ALLOWED_ORIGIN: "https://crissdj22-blip.github.io" };
}
function fakeStripe(session, status = 200) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push(url);
    assert.strictEqual(opts.headers.Authorization, "Bearer rk_live_x");
    assert.ok(url.startsWith("https://api.stripe.com/v1/checkout/sessions/" + SID + "?"));
    return new Response(JSON.stringify(session), { status });
  };
  fn.calls = calls;
  return fn;
}
const price = (over) => Object.assign({ currency: "eur", unit_amount: 699, lookup_key: null }, over);
const sess = (over) => Object.assign({
  id: SID, mode: "payment", status: "complete", payment_status: "paid",
  currency: "eur", amount_total: 699,
  created: Date.UTC(2026, 11, 9, 10) / 1000,
  line_items: { data: [{ quantity: 1, price: price() }] },
  payment_intent: { latest_charge: { refunded: false, amount_refunded: 0, disputed: false } }
}, over);

test("los planes del servidor coinciden con los de la app", () => {
  assert.deepStrictEqual(W.PLANS, CFG.plans);
  assert.strictEqual(W.CURRENCY, CFG.currency);
});

test("compra pagada y correcta → código válido para la app", async () => {
  const out = await W.licenseForSession(SID, env(), fakeStripe(sess()));
  assert.strictEqual(out.status, 200);
  assert.strictEqual(out.body.plan, "quarter");
  assert.strictEqual(out.body.expires, "2027-03-08"); // 90 días contando el 9 de diciembre
  const v = await L.verify(keys.publicJwk, out.body.code, Object.keys(CFG.plans));
  assert.ok(v.ok);
  assert.strictEqual(v.expires, "2027-03-08");
});

test("reconoce el plan por la clave de búsqueda del precio", async () => {
  const out = await W.licenseForSession(SID, env(), fakeStripe(sess({ amount_total: 1999, line_items: { data: [{ quantity: 1, price: price({ lookup_key: "meniora_year", unit_amount: 1999 }) }] } })));
  assert.strictEqual(out.body.plan, "year");
  assert.strictEqual(out.body.expires, "2027-12-08");
});

test("la misma compra siempre da el mismo plan y fecha (recuperable)", async () => {
  const a = await W.licenseForSession(SID, env(), fakeStripe(sess()));
  const b = await W.licenseForSession(SID, env(), fakeStripe(sess()));
  assert.deepStrictEqual([a.body.plan, a.body.expires], [b.body.plan, b.body.expires]);
});

test("rechaza precios que no son de un plan, otras monedas o cantidades distintas de 1", async () => {
  for (const li of [
    [{ quantity: 1, price: price({ unit_amount: 100 }) }],
    [{ quantity: 1, price: price({ currency: "usd" }) }],
    [{ quantity: 2, price: price() }],
    [{ quantity: 1, price: price() }, { quantity: 1, price: price() }],
    []
  ]) {
    const out = await W.licenseForSession(SID, env(), fakeStripe(sess({ line_items: { data: li } })));
    assert.strictEqual(out.body.error, "wrong_amount", JSON.stringify(li));
  }
});

test("rechaza compras sin pagar, abiertas, devueltas, disputadas o inexistentes", async () => {
  for (const over of [{ payment_status: "unpaid" }, { status: "open" }, { status: "expired" }, { mode: "subscription" }]) {
    assert.strictEqual((await W.licenseForSession(SID, env(), fakeStripe(sess(over)))).body.error, "not_completed", JSON.stringify(over));
  }
  for (const ch of [{ refunded: true }, { amount_refunded: 100 }, { disputed: true }]) {
    const out = await W.licenseForSession(SID, env(), fakeStripe(sess({ payment_intent: { latest_charge: Object.assign({ refunded: false, amount_refunded: 0, disputed: false }, ch) } })));
    assert.strictEqual(out.body.error, "refunded", JSON.stringify(ch));
  }
  assert.strictEqual((await W.licenseForSession(SID, env(), fakeStripe({}, 404))).body.error, "not_found");
});

test("rechaza identificadores mal formados sin llamar a Stripe", async () => {
  const f = fakeStripe(sess());
  for (const id of ["", "abc", "cs_live_../../v1/charges", SID + "?expand[]=x", "pi_123456789012345"]) {
    assert.strictEqual((await W.licenseForSession(id, env(), f)).body.error, "invalid_id", id);
  }
  assert.strictEqual(f.calls.length, 0);
});

test("sin configurar → avisa sin llamar a Stripe", async () => {
  const f = fakeStripe(sess());
  assert.strictEqual((await W.licenseForSession(SID, {}, f)).body.error, "not_configured");
  assert.strictEqual(f.calls.length, 0);
});

test("el servidor responde a la app (CORS) y a /", async () => {
  const pre = await W.default.fetch(new Request("https://x.workers.dev/license", { method: "OPTIONS", headers: { Origin: "https://crissdj22-blip.github.io" } }), env());
  assert.strictEqual(pre.status, 204);
  assert.strictEqual(pre.headers.get("Access-Control-Allow-Origin"), "https://crissdj22-blip.github.io");
  const health = await (await W.default.fetch(new Request("https://x.workers.dev/"), env())).json();
  assert.deepStrictEqual(health, { ok: true, service: "meniora-pagos", configured: true });
});

test("la app y el servidor aceptan el mismo formato de identificador", () => {
  const app = require("fs").readFileSync(require("path").join(__dirname, "..", "js", "app.js"), "utf8");
  assert.ok(app.includes("const SESSION_RE = " + W.SESSION_RE.toString() + ";"));
});

test("rechaza cupones, descuentos y totales distintos del precio del plan", async () => {
  for (const over of [
    { amount_total: 0 },                 // cupón del 100 %
    { amount_total: 1 },                 // descuento a 0,01 €
    { amount_total: 698 },
    { amount_total: 700 },
    { amount_total: 299 },               // pagó el mensual, precio trimestral
    { currency: "usd" },                 // sesión en otra moneda
    { currency: undefined },
    { amount_total: undefined }
  ]) {
    const out = await W.licenseForSession(SID, env(), fakeStripe(sess(over)));
    assert.strictEqual(out.body.error, "wrong_amount", JSON.stringify(over));
  }
});

test("rechaza lookup_key desconocido o conocido con importe distinto", async () => {
  for (const li of [
    [{ quantity: 1, price: price({ lookup_key: "otro_producto" }) }],                       // mismo importe, otro producto
    [{ quantity: 1, price: price({ lookup_key: "meniora_year", unit_amount: 1 }) }],        // lookup anual a 0,01 €
    [{ quantity: 1, price: price({ lookup_key: "meniora_year", unit_amount: 1999, currency: "usd" }) }]
  ]) {
    const out = await W.licenseForSession(SID, env(), fakeStripe(sess({ amount_total: 1999, line_items: { data: li } })));
    assert.strictEqual(out.body.error, "wrong_amount", JSON.stringify(li));
  }
  // planForPrice directo: criterio documentado
  assert.strictEqual(W.planForPrice(price({ lookup_key: "meniora_month", unit_amount: 299 })), "month");
  assert.strictEqual(W.planForPrice(price({ lookup_key: "meniora_month", unit_amount: 699 })), null);
  assert.strictEqual(W.planForPrice(price({ lookup_key: "desconocido" })), null);
  assert.strictEqual(W.planForPrice(price({ currency: "usd", lookup_key: "meniora_quarter" })), null);
});

test("un fallo de Stripe se registra sin secretos y la respuesta es genérica", async () => {
  const logs = [];
  const orig = console.error;
  console.error = (...a) => logs.push(a.join(" "));
  try {
    const out = await W.licenseForSession(SID, env(), fakeStripe(
      { error: { code: "resource_missing", type: "invalid_request_error", message: "No such checkout.session: " + SID } }, 404));
    assert.deepStrictEqual(out, { status: 404, body: { error: "not_found" } });
    const out502 = await W.licenseForSession(SID, env(), fakeStripe(
      { error: { code: "api_key_expired", type: "authentication_error" } }, 401));
    assert.deepStrictEqual(out502, { status: 502, body: { error: "stripe_error" } });
  } finally { console.error = orig; }
  const joined = logs.join("\n");
  assert.ok(joined.includes("404") && joined.includes("resource_missing"), joined);
  assert.ok(joined.includes("401") && joined.includes("api_key_expired"), joined);
  assert.ok(!joined.includes(SID), "el registro no debe llevar el sessionId completo");
  assert.ok(!/rk_live/.test(joined), "el registro no debe llevar la clave");
});

test("renovar antes de caducar suma los días a los que quedan", async () => {
  // Pago el 9 dic 2026 (trimestral, 90 días); Premium actual hasta el 16 dic.
  const current = await L.sign(keys.privateJwk, { p: "month", e: "2026-12-16", i: "viejo1" });
  const out = await W.licenseForSession(SID, env(), fakeStripe(sess()), current);
  assert.strictEqual(out.status, 200);
  assert.strictEqual(out.body.expires, "2027-03-16"); // 16 dic + 90 días, sin perder los 7
});

test("sin código actual, caducado, falso o de la misma compra no suma", async () => {
  const base = "2027-03-08";
  const expired = await L.sign(keys.privateJwk, { p: "month", e: "2026-12-01", i: "viejo2" });
  assert.strictEqual((await W.licenseForSession(SID, env(), fakeStripe(sess()), expired)).body.expires, base);
  assert.strictEqual((await W.licenseForSession(SID, env(), fakeStripe(sess()), "SS1.falso.falso")).body.expires, base);
  const same = await L.sign(keys.privateJwk, { p: "quarter", e: "2026-12-16", i: "st-" + SID.slice(-16) });
  assert.strictEqual((await W.licenseForSession(SID, env(), fakeStripe(sess()), same)).body.expires, base);
  const far = await L.sign(keys.privateJwk, { p: "year", e: "2027-06-01", i: "viejo3" });
  assert.strictEqual((await W.licenseForSession(SID, env(), fakeStripe(sess()), far)).body.expires, base);
});

test("renovar desde el primer aviso (10 días) suma también en el plan anual", async () => {
  // Pago anual el 9 dic 2026; Premium actual hasta el 19 dic (10 días después).
  const current = await L.sign(keys.privateJwk, { p: "year", e: "2026-12-19", i: "viejo4" });
  const out = await W.licenseForSession(SID, env(), fakeStripe(sess({
    amount_total: 1999,
    line_items: { data: [{ quantity: 1, price: price({ lookup_key: "meniora_year", unit_amount: 1999 }) }] }
  })), current);
  assert.strictEqual(out.body.expires, "2027-12-19"); // 19 dic 2026 + 365 días
});
