// Pruebas de integridad: impiden publicar una versión rota de Meniora.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

global.SS_DATA = require("../js/data.js");
require("../js/i18n.js");
require("../js/i18n-plans.js");
const T = globalThis.SS_I18N;
const C = require("../js/calc.js");
const CFG = require("../js/config.js");

test("todos los archivos que guarda el modo sin conexión existen", () => {
  const list = read("sw.js").match(/const ASSETS = \[([\s\S]*?)\];/)[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1));
  list.filter((f) => f !== "./").forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, f)), "falta " + f));
});

test("todos los scripts, estilos e iconos enlazados existen", () => {
  ["index.html", "admin.html", "legal.html"].forEach((page) => {
    const refs = [...read(page).matchAll(/(?:src|href)="([^"#:]+)"/g)].map((m) => m[1]);
    refs.forEach((r) => assert.ok(fs.existsSync(path.join(ROOT, r)), page + " → falta " + r));
  });
  JSON.parse(read("manifest.webmanifest")).icons.forEach((i) => assert.ok(fs.existsSync(path.join(ROOT, i.src)), "falta " + i.src));
});

test("los 3 idiomas tienen exactamente los mismos textos", () => {
  const keys = (l) => Object.keys(T[l]).sort();
  for (const l of ["ro", "en"]) {
    assert.deepStrictEqual(keys(l), keys("es"), "textos distintos en " + l);
    for (const k of keys("es")) {
      assert.strictEqual(typeof T[l][k], typeof T.es[k], l + "." + k);
      if (Array.isArray(T.es[k])) assert.strictEqual(T[l][k].length, T.es[k].length, l + "." + k);
      else assert.ok(String(T[l][k]).trim(), l + "." + k + " vacío");
    }
  }
});

test("los textos usan los mismos huecos {variables} en cada idioma", () => {
  const vars = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(T.es)) for (const l of ["ro", "en"]) assert.strictEqual(vars(T[l][k]), vars(T.es[k]), l + "." + k);
});

test("los alimentos tienen nombre en los 3 idiomas y el menú es completo", () => {
  Object.entries(C.FOODS).forEach(([id, f]) => ["es", "ro", "en"].forEach((l) => assert.ok(f.name[l], id + " sin nombre " + l)));
  assert.strictEqual(C.WEEK.length, 7);
  C.WEEK.forEach((day, i) => {
    assert.strictEqual(day.length, 4, "día " + i);
    day.forEach((meal) => meal.forEach(([id, q]) => { assert.ok(C.FOODS[id], "alimento desconocido " + id); assert.ok(q > 0); }));
  });
});

test("cada comida tiene plato con nombre en los 3 idiomas y su desglose suma el total del menú", () => {
  assert.strictEqual(C.DISHES.length, 7);
  C.DISHES.forEach((day, d) => {
    assert.strictEqual(day.length, 4, "día " + d);
    day.forEach((dish, m) => ["es", "ro", "en"].forEach((l) => assert.ok(dish[l] && dish[l].trim(), `plato ${d}/${m} sin nombre ${l}`)));
  });
  C.buildWeek(1600).forEach((day) => {
    const porPlato = day.map((meal) => C.sumMeal(meal).kcal);
    const desglose = day.flatMap((meal) => meal.map(([id, q]) => C.itemNutrition(id, q).kcal));
    assert.ok(Math.abs(porPlato.reduce((a, b) => a + b, 0) - C.sumDay(day).kcal) < 1e-9);
    assert.ok(Math.abs(desglose.reduce((a, b) => a + b, 0) - C.sumDay(day).kcal) < 1e-9);
  });
});

test("cada plato tiene foto incrustada y se guarda sin conexión", () => {
  const assets = read("sw.js").match(/const ASSETS = \[([\s\S]*?)\];/)[1];
  const fotos = require("../js/platos-img.js").flat();
  assert.strictEqual(fotos.length, 28);
  assert.strictEqual(new Set(fotos).size, 28, "hay fotos de plato repetidas");
  fotos.forEach((img) => {
    assert.match(img, /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/);
    assert.ok(img.length < 80 * 1024, "foto incrustada demasiado pesada");
  });
  assert.ok(assets.includes('"./js/platos-img.js"'), "las fotos no están en la lista sin conexión");
  assert.ok(read("index.html").includes('src="js/platos-img.js"'), "index.html no carga las fotos");
});

test("la configuración de planes y pagos es válida", () => {
  assert.match(CFG.appUrl, /^https:\/\/.+\/$/);
  for (const [id, p] of Object.entries(CFG.plans)) {
    assert.ok(Number.isInteger(p.days) && p.days > 0, id + ".days");
    assert.ok(p.price > 0, id + ".price");
    const link = CFG.paymentLinks[id];
    assert.ok(link === "" || /^https:\/\//.test(link), id + ": el enlace de pago debe empezar por https://");
  }
  assert.ok(CFG.licensePublicKey && CFG.licensePublicKey.x && CFG.licensePublicKey.x !== "__X__");
  assert.ok(CFG.warnDays.every((d) => Number.isInteger(d) && d > 0));
});

test("ninguna clave privada se ha subido por error", () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === ".git" || e.name === "node_modules" ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  walk(ROOT).filter((f) => /\.(json|js|html|txt|pem)$/.test(f) && f !== __filename).forEach((f) => {
    const s = fs.readFileSync(f, "utf8");
    assert.ok(!/"d"\s*:\s*"[A-Za-z0-9_-]{40,}"/.test(s) && !/PRIVATE KEY-----/.test(s), "posible clave privada en " + path.relative(ROOT, f));
  });
});

test("el importe de cada enlace de PayPal coincide con el precio del plan", () => {
  for (const [id, p] of Object.entries(CFG.plans)) {
    const m = /paypal\.me\/[^/]+\/([\d.]+)([A-Z]{3})?$/i.exec(CFG.paymentLinks[id] || "");
    if (!m) continue;
    assert.strictEqual(Number(m[1]), p.price, id + ": el enlace cobra " + m[1] + " pero el plan cuesta " + p.price);
    if (m[2]) assert.strictEqual(m[2].toUpperCase(), CFG.currency, id + ": moneda distinta");
  }
});

test("los enlaces de Stripe son enlaces de pago válidos y distintos", () => {
  const links = Object.values(CFG.paymentLinks).filter((l) => /stripe\.com/.test(l));
  links.forEach((l) => assert.match(l, /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/, "enlace de Stripe no válido: " + l));
  assert.strictEqual(new Set(links).size, links.length, "hay enlaces de Stripe repetidos entre planes");
});

test("el correo de contacto tiene un formato válido", () => {
  assert.ok(CFG.contactEmail === "" || /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(CFG.contactEmail), "correo no válido");
});

test("la configuración del pago automático es coherente", () => {
  const c = CFG.checkout;
  assert.ok(c && typeof c.licenseApi === "string");
  if (c.licenseApi) {
    assert.match(c.licenseApi, /^https:\/\/[^/]+\/?$/, "licenseApi debe ser https://… sin ruta");
    assert.ok(Object.values(CFG.paymentLinks).every(Boolean), "el pago automático necesita los enlaces de pago de los 3 planes");
  }
});

test("CSP y referrer en las 3 páginas, sin scripts ni estilos inline que la rompan", () => {
  for (const page of ["index.html", "legal.html", "admin.html"]) {
    const html = read(page);
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
    assert.ok(csp, page + " sin CSP");
    assert.ok(csp[1].includes("script-src 'self'"), page + ": script-src debe ser 'self'");
    assert.ok(!csp[1].includes("script-src 'self' 'unsafe-inline'"), page + ": scripts inline no permitidos");
    assert.ok(csp[1].includes("object-src 'none'"), page + " sin object-src 'none'");
    assert.ok(html.includes('<meta name="referrer" content="no-referrer">'), page + " sin referrer");
    assert.ok(!/<script>(?![^<]*src=)/.test(html.replace(/<script src="[^"]+"><\/script>/g, "")), page + " con script inline");
    assert.ok(!/\son\w+="/.test(html), page + " con manejador inline (onclick…)");
  }
  // La CSP de la app permite justo el Worker configurado, ni más ni menos.
  const index = read("index.html");
  if (CFG.checkout.licenseApi) {
    assert.ok(index.includes("connect-src 'self' " + CFG.checkout.licenseApi), "connect-src no coincide con licenseApi");
  }
  assert.ok(index.includes("img-src 'self' data:"), "las fotos data: deben cargar");
});

test("el service worker solo cachea respuestas correctas", () => {
  const sw = read("sw.js");
  assert.ok(/if \(res\.ok\)/.test(sw), "sw.js debe comprobar res.ok antes de cachear");
  assert.ok(sw.includes('"./js/legal.js"'), "legal.js debe estar sin conexión");
});

test("Premium exige firma verificada en memoria, no solo la fecha guardada", () => {
  const app = read("js/app.js");
  assert.ok(app.includes("let licenseVerified = false;"), "falta la bandera en memoria");
  assert.ok(/function isPremium\(\) \{\s*return !!\(licenseVerified/.test(app), "isPremium debe exigir licenseVerified");
  assert.ok(app.includes("verifyStoredLicense()"), "debe re-verificar al cargar");
  assert.ok(app.includes("await verifiedLicense(clean.license)"), "debe verificar la licencia importada");
  // sanitize descarta licencias sin código firmado.
  assert.ok(/typeof l\.code === "string"/.test(app), "sanitize debe exigir el código");
});
