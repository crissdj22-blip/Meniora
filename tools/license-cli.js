#!/usr/bin/env node
/* Herramienta del propietario (alternativa a admin.html).
 *   node tools/license-cli.js keygen <archivo-clave-privada.json>
 *   node tools/license-cli.js issue  <archivo-clave-privada.json> <month|quarter|year> [AAAA-MM-DD inicio]
 * La clave privada NUNCA debe subirse al repositorio.
 */
const fs = require("node:fs");
const L = require("../js/license.js");
const CONFIG = require("../js/config.js");

(async () => {
  const [cmd, file, plan, start] = process.argv.slice(2);
  if (cmd === "keygen" && file) {
    if (fs.existsSync(file)) { console.error("Ya existe " + file + "; no se sobrescribe."); process.exit(1); }
    const { privateJwk, publicJwk } = await L.generateKeyPair();
    fs.writeFileSync(file, JSON.stringify(privateJwk, null, 2), { mode: 0o600 });
    console.log("Clave privada guardada en " + file);
    console.log("Pega esta clave pública en js/config.js → licensePublicKey:");
    console.log(JSON.stringify(publicJwk));
  } else if (cmd === "issue" && file && CONFIG.plans[plan]) {
    const priv = JSON.parse(fs.readFileSync(file, "utf8"));
    const code = await L.issue(priv, plan, CONFIG.plans[plan].days, start ? new Date(start + "T12:00:00") : new Date());
    const v = await L.verify(CONFIG.licensePublicKey, code);
    console.log("Código: " + code);
    console.log("Enlace: " + CONFIG.appUrl + "#activate=" + code);
    console.log("Válido hasta (incluido): " + (v.ok ? v.expires : "¡la clave pública de config.js no coincide!"));
  } else {
    console.log("Uso:\n  node tools/license-cli.js keygen clave-privada.json\n  node tools/license-cli.js issue clave-privada.json <month|quarter|year> [AAAA-MM-DD]");
  }
})();
