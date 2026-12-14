/* Meniora — admin.html (sin scripts inline: lo exige la CSP). */
(function () {
  const CFG = window.SS_CONFIG, L = window.SS_LICENSE, $ = (id) => document.getElementById(id);
  let priv = null, lastCode = "";
  const names = { es: { month: "Mensual", quarter: "Trimestral", year: "Anual" }, ro: { month: "Lunar", quarter: "Trimestrial", year: "Anual" }, en: { month: "Monthly", quarter: "Quarterly", year: "Yearly" } };
  const toast = (m) => { const el = $("toast"); el.textContent = m; el.classList.add("show"); setTimeout(() => el.classList.remove("show"), 2200); };

  Object.keys(CFG.plans).forEach((id) => {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = names.es[id] + " — " + CFG.plans[id].days + " días — " + CFG.plans[id].price.toLocaleString("es", { style: "currency", currency: CFG.currency });
    $("plan").appendChild(o);
  });
  $("start").value = L.isoDate(new Date());

  $("keyFile").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const k = JSON.parse(await f.text());
      // Comprueba que la clave privada corresponde a la pública de la app.
      const test = await L.issue(k, "month", 1);
      const v = await L.verify(CFG.licensePublicKey, test);
      if (!v.ok) throw new Error("La clave privada no corresponde a la clave pública de js/config.js.");
      priv = k;
      $("keyStatus").innerHTML = '<span class="ok">✓ Clave cargada y verificada.</span>';
      $("gen").disabled = false;
    } catch (err) {
      $("keyStatus").textContent = "✗ " + (err.message || "Archivo no válido.");
    }
  });

  const msgs = {
    es: (n, d, link, code) => "¡Gracias por tu compra de Meniora " + n + "!\n\nPara activar tu plan, abre este enlace en el móvil donde usas la app:\n" + link + "\n\nO copia este código en Planes → \"Tengo un código de activación\":\n" + code + "\n\nTu plan Premium es válido hasta el " + d + " (incluido). Es un pago único: NO se renovará automáticamente. Al terminar volverás al plan Gratis sin ningún cobro.",
    ro: (n, d, link, code) => "Mulțumim pentru achiziția Meniora " + n + "!\n\nPentru a activa planul, deschide acest link pe telefonul pe care folosești aplicația:\n" + link + "\n\nSau copiază acest cod în Planuri → \"Am un cod de activare\":\n" + code + "\n\nPlanul Premium este valabil până la " + d + " (inclusiv). Este o plată unică: NU se reînnoiește automat. La final vei reveni la planul Gratuit, fără nicio plată.",
    en: (n, d, link, code) => "Thank you for buying Meniora " + n + "!\n\nTo activate your plan, open this link on the phone where you use the app:\n" + link + "\n\nOr paste this code in Plans → \"I have an activation code\":\n" + code + "\n\nYour Premium plan is valid until " + d + " (inclusive). It's a one-time payment: it will NOT renew automatically. When it ends you'll go back to the Free plan with no charge."
  };

  $("gen").addEventListener("click", async () => {
    const plan = $("plan").value, lang = $("lang").value;
    const start = new Date($("start").value + "T12:00:00");
    if (isNaN(start)) return toast("Fecha no válida");
    const code = await L.issue(priv, plan, CFG.plans[plan].days, start);
    const v = await L.verify(CFG.licensePublicKey, code);
    lastCode = code;
    const d = new Date(v.expires + "T12:00:00").toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });
    const link = CFG.appUrl + "#activate=" + code;
    $("validity").textContent = "✓ Código válido hasta el " + v.expires + " (incluido).";
    $("message").value = msgs[lang](names[lang][plan], d, link, code);
    $("out").hidden = false;
  });

  const copy = async (txt) => { try { await navigator.clipboard.writeText(txt); toast("Copiado"); } catch (e) { toast("No se pudo copiar"); } };
  $("copyMsg").addEventListener("click", () => copy($("message").value));
  $("copyCode").addEventListener("click", () => copy(lastCode));

  $("newKeys").addEventListener("click", async () => {
    if (!confirm("¿Seguro? Los códigos ya emitidos dejarán de funcionar cuando publiques la nueva clave pública.")) return;
    const { privateJwk, publicJwk } = await L.generateKeyPair();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(privateJwk, null, 2)], { type: "application/json" }));
    a.download = "slimsmart-clave-privada.json";
    document.body.appendChild(a); a.click(); a.remove();
    $("pubOut").value = JSON.stringify(publicJwk);
    $("newKeysOut").hidden = false;
    toast("Clave privada descargada. Guárdala en un lugar seguro.");
  });
})();
