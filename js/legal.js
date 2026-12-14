/* Meniora — legal.html (sin scripts inline: lo exige la CSP). */
(function () {
  let lang = "es";
  try { lang = (JSON.parse(localStorage.getItem("slimsmart.v1")) || {}).lang || (navigator.language || "es").slice(0, 2); } catch (e) {}
  if (!["es", "ro", "en"].includes(lang)) lang = "es";
  const sel = document.getElementById("lang");
  const apply = (l) => {
    document.documentElement.lang = l;
    document.querySelectorAll("section[lang]").forEach((s) => s.classList.toggle("on", s.lang === l));
    sel.value = l;
  };
  sel.addEventListener("change", () => apply(sel.value));
  apply(lang);
  const c = window.SS_CONFIG;
  document.getElementById("seller").textContent = c.sellerName + (c.contactEmail ? " · " + c.contactEmail : "");
})();
