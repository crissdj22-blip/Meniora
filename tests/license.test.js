const test = require("node:test");
const assert = require("node:assert");
const L = require("../js/license.js");

test("código firmado se verifica y caduca según el plan", async () => {
  const { privateJwk, publicJwk } = await L.generateKeyPair();
  const code = await L.issue(privateJwk, "month", 30, new Date(2026, 0, 1, 12));
  const v = await L.verify(publicJwk, code, ["month", "quarter", "year"]);
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.plan, "month");
  assert.strictEqual(v.expires, "2026-01-30"); // 30 días incluyendo el 1 de enero
});

test("rechaza códigos manipulados o de otra clave", async () => {
  const a = await L.generateKeyPair();
  const b = await L.generateKeyPair();
  const code = await L.issue(a.privateJwk, "year", 365);
  assert.strictEqual((await L.verify(b.publicJwk, code)).reason, "signature");
  const [pre, body, sig] = code.split(".");
  const forged = Buffer.from(JSON.stringify({ p: "year", e: "2099-12-31", i: "x" })).toString("base64url");
  assert.strictEqual((await L.verify(a.publicJwk, pre + "." + forged + "." + sig)).ok, false);
  assert.strictEqual((await L.verify(a.publicJwk, "hola")).reason, "format");
  assert.strictEqual((await L.verify(a.publicJwk, code, ["month"])).reason, "plan");
  assert.strictEqual((await L.verify({ x: "__X__" }, code)).reason, "nokey");
});

test("días restantes y caducidad (vuelta al plan gratuito)", () => {
  const now = new Date(2026, 0, 30, 10).getTime();
  assert.strictEqual(L.daysLeft("2026-01-30", now), 1);   // último día
  assert.strictEqual(L.daysLeft("2026-02-05", now), 7);
  assert.strictEqual(L.daysLeft("2026-01-29", now), 0);   // caducado → Gratis
  assert.strictEqual(L.daysLeft("2026-01-30", new Date(2026, 0, 31, 0, 0, 1).getTime()), 0);
});

test("la clave pública de config.js es válida", async () => {
  const C = require("../js/config.js");
  assert.notStrictEqual(C.licensePublicKey.x, "__X__");
  const { privateJwk } = await L.generateKeyPair();
  const code = await L.issue(privateJwk, "month", 30);
  assert.strictEqual((await L.verify(C.licensePublicKey, code)).reason, "signature");
});

test("rechaza fechas de caducidad imposibles o absurdas aunque la firma sea válida", async () => {
  const { privateJwk, publicJwk } = await L.generateKeyPair();
  for (const e of ["2026-13-45", "2026-02-30", "2027-02-29", "9999-12-31", "2101-01-01", "1999-12-31", "2026-1-1", "ayer"]) {
    const code = await L.sign(privateJwk, { p: "year", e, i: "x" });
    assert.strictEqual((await L.verify(publicJwk, code, ["year"])).ok, false, e);
    assert.strictEqual(L.isValidExpiry(e), false, e);
  }
  for (const e of ["2028-02-29", "2026-12-31", "2100-12-31"]) {
    const code = await L.sign(privateJwk, { p: "year", e, i: "x" });
    assert.strictEqual((await L.verify(publicJwk, code, ["year"])).ok, true, e);
    assert.strictEqual(L.isValidExpiry(e), true, e);
  }
  // Payload sin id o con id no textual: rechazado.
  for (const payload of [{ p: "year", e: "2027-01-01" }, { p: "year", e: "2027-01-01", i: 7 }, { p: "year", e: "2027-01-01", i: "" }]) {
    const code = await L.sign(privateJwk, payload);
    assert.strictEqual((await L.verify(publicJwk, code, ["year"])).ok, false, JSON.stringify(payload));
  }
});
