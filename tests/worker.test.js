// Pruebas del servidor de pagos automáticos (PayPal simulado).
const test = require("node:test");
const assert = require("node:assert");
const L = require("../js/license.js");
const CFG = require("../js/config.js");

let W, keys;
test.before(async () => {
  W = await import("../worker/meniora-pagos.mjs");
  keys = await L.generateKeyPair();
});

function env() {
  return { PAYPAL_CLIENT_ID: "id", PAYPAL_SECRET: "secret", LICENSE_PRIVATE_JWK: JSON.stringify(keys.privateJwk), ALLOWED_ORIGIN: "https://crissdj22-blip.github.io" };
}
function fakePaypal(capture, status = 200) {
  const calls = [];
  const fn = async (url, opts) => {
    calls.push(url);
    if (url.endsWith("/v1/oauth2/token")) {
      assert.match(opts.headers.Authorization, /^Basic /);
      return new Response(JSON.stringify({ access_token: "tok" }), { status: 200 });
    }
    assert.strictEqual(opts.headers.Authorization, "Bearer tok");
    return new Response(JSON.stringify(capture), { status });
  };
  fn.calls = calls;
  return fn;
}
const cap = (over) => Object.assign({ id: "8AB12345CD678901E", status: "COMPLETED", amount: { currency_code: "EUR", value: "6.99" }, create_time: "2026-12-09T10:00:00Z" }, over);

test("los planes del servidor coinciden con los de la app", () => {
  assert.deepStrictEqual(W.PLANS, CFG.plans);
  assert.strictEqual(W.CURRENCY, CFG.currency);
});

test("pago real y correcto → código válido para la app", async () => {
  const out = await W.licenseForCapture("8AB12345CD678901E", env(), fakePaypal(cap()));
  assert.strictEqual(out.status, 200);
  assert.strictEqual(out.body.plan, "quarter");
  assert.strictEqual(out.body.expires, "2027-03-08"); // 90 días contando el 9 de diciembre
  const v = await L.verify(keys.publicJwk, out.body.code, Object.keys(CFG.plans));
  assert.ok(v.ok);
  assert.strictEqual(v.expires, "2027-03-08");
});

test("el mismo pago siempre da el mismo plan y fecha (recuperable)", async () => {
  const a = await W.licenseForCapture("8AB12345CD678901E", env(), fakePaypal(cap()));
  const b = await W.licenseForCapture("8AB12345CD678901E", env(), fakePaypal(cap()));
  assert.deepStrictEqual([a.body.plan, a.body.expires], [b.body.plan, b.body.expires]);
});

test("rechaza importes que no son de un plan (por ejemplo, 1 €)", async () => {
  const out = await W.licenseForCapture("8AB12345CD678901E", env(), fakePaypal(cap({ amount: { currency_code: "EUR", value: "1.00" } })));
  assert.strictEqual(out.body.error, "wrong_amount");
  const usd = await W.licenseForCapture("8AB12345CD678901E", env(), fakePaypal(cap({ amount: { currency_code: "USD", value: "6.99" } })));
  assert.strictEqual(usd.body.error, "wrong_amount");
});

test("rechaza pagos devueltos, pendientes o inexistentes", async () => {
  for (const s of ["REFUNDED", "PARTIALLY_REFUNDED", "PENDING", "DECLINED"]) {
    const out = await W.licenseForCapture("8AB12345CD678901E", env(), fakePaypal(cap({ status: s })));
    assert.strictEqual(out.body.error, "not_completed", s);
  }
  const nf = await W.licenseForCapture("8AB12345CD678901E", env(), fakePaypal({}, 404));
  assert.strictEqual(nf.body.error, "not_found");
});

test("rechaza números de pago mal formados sin llamar a PayPal", async () => {
  const f = fakePaypal(cap());
  for (const id of ["", "abc", "../../v1/x", "8AB12345CD678901E?x=1"]) {
    assert.strictEqual((await W.licenseForCapture(id, env(), f)).body.error, "invalid_id");
  }
  assert.strictEqual(f.calls.length, 0);
});

test("sin configurar → avisa sin llamar a PayPal", async () => {
  const out = await W.licenseForCapture("8AB12345CD678901E", {}, fakePaypal(cap()));
  assert.strictEqual(out.body.error, "not_configured");
});

test("el servidor responde a la app (CORS) y a /", async () => {
  const pre = await W.default.fetch(new Request("https://x.workers.dev/license", { method: "OPTIONS", headers: { Origin: "https://crissdj22-blip.github.io" } }), env());
  assert.strictEqual(pre.status, 204);
  assert.strictEqual(pre.headers.get("Access-Control-Allow-Origin"), "https://crissdj22-blip.github.io");
  const health = await (await W.default.fetch(new Request("https://x.workers.dev/"), env())).json();
  assert.deepStrictEqual(health, { ok: true, service: "meniora-pagos", configured: true });
});
