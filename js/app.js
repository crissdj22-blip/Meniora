/* Meniora — interfaz y estado de la app. */
(function () {
  "use strict";
  const C = window.SS_CALC;
  const I18N = window.SS_I18N;
  const CFG = window.SS_CONFIG;
  const LIC = window.SS_LICENSE;
  const PLAN_IDS = Object.keys(CFG.plans);
  const STORE_KEY = "slimsmart.v1";
  const $ = (id) => document.getElementById(id);

  // ---------- Estado ----------
  function defaultState() {
    const nav = (navigator.language || "es").slice(0, 2);
    return {
      lang: I18N[nav] ? nav : "es",
      profile: null,
      eaten: {},   // { "2026-12-08": [true,false,false,false] }
      water: {},   // { "2026-12-08": 3 }
      weights: [], // [{ date, kg }]
      shop: {},    // { foodId: true }
      license: null,     // { plan, expires, id, code } — plan Premium activo
      lastLicense: null, // último plan terminado
      notices: {}        // avisos ya mostrados { "<id>:7": true, "<id>:end": true }
    };
  }

  // ---------- Protección de datos ----------
  // Copia de seguridad automática y saneado al cargar: los datos (y el plan pagado)
  // nunca se borran por un archivo dañado ni por una actualización de la app.
  const BACKUP_KEY = STORE_KEY + ".backup";
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

  function sanitize(raw) {
    const d = defaultState();
    if (!isObj(raw)) return null;
    if (I18N[raw.lang]) d.lang = raw.lang;
    if (isObj(raw.profile)) {
      const p = Object.assign({}, raw.profile);
      if (p.target === undefined) p.target = null;
      if (!C.validateProfile(p).length) d.profile = p;
    }
    if (isObj(raw.eaten)) Object.keys(raw.eaten).forEach((k) => {
      if (DATE_RE.test(k) && Array.isArray(raw.eaten[k])) d.eaten[k] = [0, 1, 2, 3].map((i) => !!raw.eaten[k][i]);
    });
    if (isObj(raw.water)) Object.keys(raw.water).forEach((k) => {
      const n = Number(raw.water[k]);
      if (DATE_RE.test(k) && Number.isFinite(n) && n >= 0 && n <= 30) d.water[k] = Math.round(n);
    });
    if (Array.isArray(raw.weights)) d.weights = raw.weights.filter((w) =>
      isObj(w) && DATE_RE.test(w.date) && Number.isFinite(w.kg) && w.kg >= 30 && w.kg <= 350);
    if (isObj(raw.shop)) Object.keys(raw.shop).forEach((k) => { if (C.FOODS[k]) d.shop[k] = true; });
    // Una licencia solo se conserva si trae su código firmado: sin código no hay
    // nada que verificar y no debe dar Premium (p. ej. localStorage editado a mano).
    // La firma se re-verifica en memoria al cargar/importar (verifyStoredLicense).
    const lic = (l) => (isObj(l) && PLAN_IDS.includes(l.plan) && DATE_RE.test(l.expires) &&
      typeof l.id === "string" && l.id && typeof l.code === "string" && l.code.length <= 4096)
      ? { plan: l.plan, expires: l.expires, id: l.id, code: l.code } : null;
    d.license = lic(raw.license);
    d.lastLicense = lic(raw.lastLicense);
    if (isObj(raw.notices)) d.notices = raw.notices;
    return d;
  }

  function readKey(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? sanitize(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  }

  function load() {
    let main = null;
    try { main = localStorage.getItem(STORE_KEY); } catch (e) { /* almacenamiento no disponible */ }
    const fromMain = readKey(STORE_KEY);
    if (fromMain) return fromMain;
    if (main) {
      // Guarda el contenido dañado aparte (no se pierde) y recupera la copia de seguridad.
      try { localStorage.setItem(STORE_KEY + ".damaged-" + Date.now(), main); } catch (e) { /* lleno */ }
      const fromBackup = readKey(BACKUP_KEY);
      if (fromBackup) return fromBackup;
    }
    return defaultState();
  }

  let state = load();
  function save() {
    const json = JSON.stringify(Object.assign({ v: 1 }, state));
    try {
      localStorage.setItem(STORE_KEY, json);
      localStorage.setItem(BACKUP_KEY, json);
    } catch (e) {
      console.warn("Meniora: no se pudo guardar", e);
    }
  }
  // Pide al navegador que no borre los datos de la app para liberar espacio.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // ---------- Utilidades ----------
  const t = (key) => {
    const d = I18N[state.lang] || I18N.es;
    return d[key] !== undefined ? d[key] : I18N.es[key];
  };
  const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  const nf = (n, dec = 0) => Number(n).toLocaleString(state.lang, { maximumFractionDigits: dec, minimumFractionDigits: dec });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function isoDate(d = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  const todayKey = () => isoDate();
  const weekdayIndex = (d = new Date()) => (d.getDay() + 6) % 7; // lunes = 0

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2400);
  }

  function foodName(id) { return C.FOODS[id].name[state.lang] || C.FOODS[id].name.es; }
  function dishName(day, meal) { const d = C.DISHES[day][meal]; return d[state.lang] || d.es; }
  function dishPhoto(day, meal) {
    return '<img class="dish-photo" src="' + window.SS_DISH_IMG[day][meal] + '" alt="' + esc(dishName(day, meal)) + '" width="800" height="500" loading="lazy" decoding="async">';
  }
  function qtyLabel(id, q) {
    return C.FOODS[id].unit ? q + " " + t("unitPiece") : nf(q) + " g";
  }

  // ---------- Plan derivado ----------
  let summary = null;
  let week = null;

  function recompute() {
    if (!state.profile) { summary = null; week = null; return; }
    summary = C.computePlan(state.profile);
    week = C.buildWeek(summary.target);
  }

  function waterGoal() {
    return summary ? Math.max(6, Math.min(14, Math.round((summary.water * 1000) / 250))) : 8;
  }

  // ---------- Traducción estática ----------
  function applyI18n() {
    document.documentElement.lang = state.lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
    document.querySelectorAll(".langSelect").forEach((s) => { s.value = state.lang; });
  }

  // ---------- Navegación ----------
  const VIEWS = ["welcome", "today", "plan", "shop", "progress", "plans", "profile"];
  let currentView = "welcome";

  function show(view) {
    if (!["welcome", "profile", "plans"].includes(view) && !state.profile) view = "profile";
    currentView = view;
    VIEWS.forEach((v) => { $("view-" + v).hidden = v !== view; });
    $("tabbar").hidden = view === "welcome";
    document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    renderBanner();
    render(view);
    window.scrollTo(0, 0);
    if (view !== "welcome") history.replaceState(null, "", "#" + view);
  }

  function render(view) {
    ({ today: renderToday, plan: renderPlan, shop: renderShop, progress: renderProgress, plans: renderPlans, profile: renderProfile }[view] || (() => {}))();
  }

  // ---------- Hoy ----------
  function renderToday() {
    const wd = weekdayIndex();
    const di = isPremium() ? wd : wd % FREE_DAYS; // Gratis: rota los 3 menús gratuitos
    const day = week[di];
    const key = todayKey();
    const eaten = state.eaten[key] || [false, false, false, false];

    let eatenKcal = 0;
    day.forEach((meal, i) => { if (eaten[i]) eatenKcal += C.sumMeal(meal).kcal; });
    eatenKcal = Math.round(eatenKcal);
    const target = summary.target;
    const remaining = target - eatenKcal;

    $("todayEaten").textContent = nf(eatenKcal) + " kcal";
    $("todayTarget").textContent = nf(target) + " kcal";
    $("ringRemaining").textContent = nf(Math.abs(remaining));
    const circ = 2 * Math.PI * 52;
    const ratio = Math.min(1, eatenKcal / target);
    const fg = $("ringFg");
    fg.style.strokeDasharray = circ;
    fg.style.strokeDashoffset = circ * (1 - ratio);
    fg.classList.toggle("over", remaining < 0);

    // Comidas
    const box = $("todayMeals");
    box.innerHTML = "";
    day.forEach((meal, i) => {
      const s = C.sumMeal(meal);
      const div = document.createElement("div");
      div.className = "meal" + (eaten[i] ? " done" : "");
      div.innerHTML =
        '<div class="meal-head"><label class="check"><input type="checkbox"' + (eaten[i] ? " checked" : "") + "> " +
        esc(t("meals")[i]) + '</label><span class="kcal">' + nf(s.kcal) + " kcal</span></div>" +
        dishPhoto(di, i) +
        '<p class="dish">' + esc(dishName(di, i)) + "</p>" +
        "<ul>" + meal.map(([id, q]) => "<li><span>" + esc(foodName(id)) + '</span><span class="q">' + qtyLabel(id, q) + " · " + nf(C.itemNutrition(id, q).kcal) + " kcal</span></li>").join("") + "</ul>";
      div.querySelector("input").addEventListener("change", (e) => {
        const arr = (state.eaten[key] || [false, false, false, false]).slice();
        arr[i] = e.target.checked;
        state.eaten[key] = arr;
        save();
        renderToday();
      });
      box.appendChild(div);
    });

    // Agua
    const goal = waterGoal();
    const n = state.water[key] || 0;
    const row = $("waterRow");
    row.innerHTML = "";
    for (let i = 0; i < goal; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = i < n ? "💧" : "";
      b.className = i < n ? "on" : "";
      b.setAttribute("aria-label", (i + 1) + " / " + goal);
      b.addEventListener("click", () => {
        state.water[key] = (i + 1 === n) ? i : i + 1;
        save();
        renderToday();
      });
      row.appendChild(b);
    }
    $("waterCount").textContent = n;
    $("waterGoal").textContent = goal;

    // SmartCoach
    const tips = [];
    const premium = isPremium();
    if (premium && eatenKcal > 0) {
      tips.push(remaining >= 0
        ? (eaten.every(Boolean) ? t("coachDone") : fmt(t("coachLeft"), { kcal: nf(remaining) }))
        : fmt(t("coachOver"), { kcal: nf(-remaining) }));
    }
    if (premium && n < goal) tips.push(fmt(t("coachWater"), { n, goal }));
    const ws = sortedWeights();
    if (premium && ws.length >= 2) {
      const diff = ws[ws.length - 1].kg - ws[0].kg;
      if (diff <= -0.1) tips.push(fmt(t("coachTrendDown"), { kg: nf(-diff, 1) }));
      else if (diff >= 0.5 && state.profile.goal === "lose") tips.push(fmt(t("coachTrendUp"), { kg: nf(diff, 1) }));
    }
    const all = t("tips");
    const dayNum = Math.floor(Date.now() / 86400000);
    tips.push(all[dayNum % all.length]);
    $("coachList").innerHTML = tips.map((x) => "<li>" + esc(x) + "</li>").join("");
  }

  // ---------- Menú ----------
  let selectedDay = weekdayIndex();
  let planViewed = false;

  function renderPlan() {
    if (!planViewed) { planViewed = true; if (!isPremium()) selectedDay = weekdayIndex() % FREE_DAYS; }
    $("planIntro").textContent = fmt(t("planIntro"), { kcal: nf(summary.target) });
    const tabs = $("dayTabs");
    tabs.innerHTML = "";
    t("days").forEach((name, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", i === selectedDay ? "true" : "false");
      b.textContent = (i >= FREE_DAYS && !isPremium() ? "🔒 " : "") + name;
      if (i >= FREE_DAYS && !isPremium()) b.className = "lockedtab";
      b.addEventListener("click", () => { selectedDay = i; renderPlan(); });
      tabs.appendChild(b);
    });

    if (selectedDay >= FREE_DAYS && !isPremium()) {
      $("planDay").innerHTML = lockedCard();
      bindGoto($("planDay"));
      return;
    }
    const day = week[selectedDay];
    const tot = C.sumDay(day);
    let html = '<div class="card"><h2>' + esc(t("days")[selectedDay]) + "</h2>";
    day.forEach((meal, i) => {
      const s = C.sumMeal(meal);
      html += '<div class="meal"><div class="meal-head"><h3>' + esc(t("meals")[i]) + '</h3><span class="kcal">' + nf(s.kcal) + " kcal</span></div>" +
        dishPhoto(selectedDay, i) +
        '<p class="dish">' + esc(dishName(selectedDay, i)) + "</p><ul>" +
        meal.map(([id, q]) => {
          const n = C.itemNutrition(id, q);
          return "<li><span>" + esc(foodName(id)) + '</span><span class="q">' + qtyLabel(id, q) + " · " + nf(n.kcal) + " kcal</span></li>";
        }).join("") + "</ul></div>";
    });
    html += '<div class="totals"><span>' + esc(t("total")) + "</span><span>" + nf(tot.kcal) + " kcal</span></div>";
    html += '<p class="muted small">' + esc(t("protein")) + " " + nf(tot.p) + " g · " + esc(t("carbs")) + " " + nf(tot.c) + " g · " + esc(t("fat")) + " " + nf(tot.f) + " g</p>";
    html += "</div>";
    $("planDay").innerHTML = html;
    const sel = tabs.children[selectedDay];
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest", inline: "center" });
  }

  // ---------- Compra ----------
  function shopItems() {
    return C.shoppingList(week).sort((a, b) => foodName(a.id).localeCompare(foodName(b.id), state.lang));
  }

  function renderShop() {
    const ul = $("shopList");
    const premium = isPremium();
    $("shopLocked").innerHTML = premium ? "" : lockedCard();
    bindGoto($("shopLocked"));
    $("shopCard").hidden = !premium;
    if (!premium) return;
    ul.innerHTML = "";
    shopItems().forEach((it) => {
      const li = document.createElement("li");
      const got = !!state.shop[it.id];
      li.className = got ? "got" : "";
      li.innerHTML = '<label><input type="checkbox"' + (got ? " checked" : "") + "><span>" + esc(foodName(it.id)) +
        '</span><span class="muted">' + qtyLabel(it.id, it.qty) + "</span></label>";
      li.querySelector("input").addEventListener("change", (e) => {
        if (e.target.checked) state.shop[it.id] = true; else delete state.shop[it.id];
        save();
        li.className = e.target.checked ? "got" : "";
      });
      ul.appendChild(li);
    });
  }

  // ---------- Progreso ----------
  function sortedWeights() {
    return state.weights.slice().sort((a, b) => a.date.localeCompare(b.date));
  }

  function addWeight(date, kg) {
    if (!date || !Number.isFinite(kg) || kg < 30 || kg > 350) { toast(t("invalid")); return false; }
    state.weights = state.weights.filter((w) => w.date !== date);
    state.weights.push({ date, kg: Math.round(kg * 10) / 10 });
    // El registro más reciente actualiza el peso del perfil
    const latest = sortedWeights().pop();
    if (state.profile && latest) {
      state.profile.weight = latest.kg;
      recompute();
    }
    save();
    return true;
  }

  function renderProgress() {
    const ws = sortedWeights();
    $("weightDate").value = todayKey();
    const stats = $("progressStats");
    if (ws.length) {
      const first = ws[0].kg, last = ws[ws.length - 1].kg, diff = last - first;
      stats.innerHTML =
        '<div><div class="v">' + nf(first, 1) + '</div><div class="l">' + esc(t("start_")) + " (kg)</div></div>" +
        '<div><div class="v">' + nf(last, 1) + '</div><div class="l">' + esc(t("current")) + " (kg)</div></div>" +
        '<div><div class="v">' + (diff > 0 ? "+" : "") + nf(diff, 1) + '</div><div class="l">' + esc(t("change")) + " (kg)</div></div>";
    } else {
      stats.innerHTML = '<p class="muted" style="grid-column:1/-1">' + esc(t("noWeights")) + "</p>";
    }
    $("chartWrap").innerHTML = ws.length >= 2 ? (isPremium() ? chartSvg(ws) : lockedCard()) : "";
    bindGoto($("chartWrap"));

    const table = $("weightTable");
    table.innerHTML = "";
    ws.slice().reverse().forEach((w) => {
      const tr = document.createElement("tr");
      const d = new Date(w.date + "T12:00:00");
      tr.innerHTML = "<td>" + esc(d.toLocaleDateString(state.lang, { day: "numeric", month: "short", year: "numeric" })) + "</td><td><strong>" + nf(w.kg, 1) +
        ' kg</strong></td><td><button class="linkbtn" type="button">' + esc(t("del")) + "</button></td>";
      tr.querySelector("button").addEventListener("click", () => {
        state.weights = state.weights.filter((x) => x.date !== w.date);
        save();
        renderProgress();
      });
      table.appendChild(tr);
    });
  }

  function chartSvg(ws) {
    const W = 600, H = 240, P = { l: 44, r: 14, t: 14, b: 28 };
    const target = state.profile && state.profile.target;
    const vals = ws.map((w) => w.kg).concat(target ? [target] : []);
    let min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (max - min < 2) { min -= 1; max += 1; }
    const t0 = new Date(ws[0].date).getTime(), t1 = new Date(ws[ws.length - 1].date).getTime();
    const x = (d) => P.l + ((new Date(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
    const y = (v) => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
    let g = "";
    for (let i = 0; i <= 4; i++) {
      const v = min + ((max - min) * i) / 4;
      g += '<line x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="currentColor" stroke-opacity=".12"/>' +
        '<text x="' + (P.l - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="12" fill="currentColor" fill-opacity=".6">' + nf(v, 1) + "</text>";
    }
    if (target) {
      g += '<line x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y(target) + '" y2="' + y(target) + '" stroke="#E3B23C" stroke-dasharray="6 5" stroke-width="2"/>';
    }
    const pts = ws.map((w) => x(w.date) + "," + y(w.kg)).join(" ");
    g += '<polyline points="' + pts + '" fill="none" stroke="#2F7E5D" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>';
    ws.forEach((w) => { g += '<circle cx="' + x(w.date) + '" cy="' + y(w.kg) + '" r="4" fill="#2F7E5D"/>'; });
    const lbl = (d) => new Date(d + "T12:00:00").toLocaleDateString(state.lang, { day: "numeric", month: "short" });
    g += '<text x="' + P.l + '" y="' + (H - 6) + '" font-size="12" fill="currentColor" fill-opacity=".6">' + esc(lbl(ws[0].date)) + "</text>";
    g += '<text x="' + (W - P.r) + '" y="' + (H - 6) + '" font-size="12" text-anchor="end" fill="currentColor" fill-opacity=".6">' + esc(lbl(ws[ws.length - 1].date)) + "</text>";
    return '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(t("progressTitle")) + '">' + g + "</svg>";
  }

  // ---------- Perfil ----------
  function fillProfileForm() {
    const p = state.profile;
    if (!p) return;
    $("age").value = p.age;
    $("sex").value = p.sex;
    $("weight").value = p.weight;
    $("height").value = p.height;
    $("goal").value = p.goal;
    $("target").value = p.target != null ? p.target : "";
    $("activity").value = String(p.activity);
  }

  function renderProfile() {
    fillProfileForm();
    const box = $("results");
    if (!summary) { box.hidden = true; return; }
    box.hidden = false;
    const s = summary;
    const catKey = { under: "bmiUnder", normal: "bmiNormal", over: "bmiOver", obese: "bmiObese" }[s.bmiCategory];
    let html = "<h2>" + esc(t("resultsTitle")) + "</h2>";
    s.warnings.forEach((w) => { html += '<div class="warn">⚠️ ' + esc(t("w_" + w)) + "</div>"; });
    html += '<div class="kpis">' +
      '<div class="kpi main"><div class="v">' + nf(s.target) + ' kcal</div><div class="l">' + esc(t("targetKcal")) + "</div></div>" +
      '<div class="kpi"><div class="v">' + nf(s.bmr) + '</div><div class="l">' + esc(t("bmr")) + " (" + esc(t("perDay")) + ")</div></div>" +
      '<div class="kpi"><div class="v">' + nf(s.tdee) + '</div><div class="l">' + esc(t("tdee")) + " (" + esc(t("perDay")) + ")</div></div>" +
      '<div class="kpi"><div class="v">' + nf(s.bmi, 1) + '</div><div class="l">' + esc(t("bmi")) + " · " + esc(t(catKey)) + "</div></div>" +
      '<div class="kpi"><div class="v">' + nf(s.water, 1) + '</div><div class="l">' + esc(t("water")) + " (" + esc(t("liters")) + ")</div></div>";
    if (s.deficit > 0) {
      html += '<div class="kpi"><div class="v">−' + nf(s.deficit) + '</div><div class="l">' + esc(t("deficit")) + " (" + esc(t("perDay")) + ")</div></div>" +
        '<div class="kpi"><div class="v">' + nf(s.kgPerWeek, 2) + '</div><div class="l">' + esc(t("perWeek")) + "</div></div>";
    }
    html += "</div>";
    if (s.weeks) html += '<p><strong>🎯 ' + esc(fmt(t("eta"), { kg: nf(state.profile.target, 1), weeks: s.weeks })) + "</strong></p>";
    const m = s.macros, kp = m.p * 4, kc = m.c * 4, kf = m.f * 9, kt = kp + kc + kf;
    html += "<h3>" + esc(t("macros")) + '</h3><div class="bar"><span class="c-p" style="width:' + (kp / kt * 100) + '%"></span><span class="c-c" style="width:' + (kc / kt * 100) +
      '%"></span><span class="c-f" style="width:' + (kf / kt * 100) + '%"></span></div><div class="legend">' +
      '<span><i class="dot c-p"></i>' + esc(t("protein")) + " " + m.p + " g</span>" +
      '<span><i class="dot c-c"></i>' + esc(t("carbs")) + " " + m.c + " g</span>" +
      '<span><i class="dot c-f"></i>' + esc(t("fat")) + " " + m.f + " g</span></div>";
    html += '<p class="muted small">' + esc(t("disclaimer")) + "</p>";
    box.innerHTML = html;
  }

  function readProfileForm() {
    const num = (id) => { const v = $(id).value.trim(); return v === "" ? NaN : Number(v); };
    const targetRaw = $("target").value.trim();
    return {
      age: num("age"),
      sex: $("sex").value,
      weight: num("weight"),
      height: num("height"),
      goal: $("goal").value,
      target: targetRaw === "" ? null : Number(targetRaw),
      activity: Number($("activity").value)
    };
  }

  // ---------- Planes (pago único, sin renovación) ----------
  const FREE_DAYS = 3;

  // Premium solo si la firma del código guardado se ha verificado EN MEMORIA en
  // esta sesión. Ninguna bandera persistida vale: editar localStorage con una
  // caducidad futura (2099…) sin un código firmado válido no da Premium.
  let licenseVerified = false;

  function isPremium() {
    return !!(licenseVerified && state.license && LIC.daysLeft(state.license.expires) > 0);
  }

  /** Verifica el código de una licencia guardada/importada. Devuelve la licencia
   *  normalizada con los datos FIRMADOS (plan/caducidad/id del payload), o null. */
  async function verifiedLicense(lic) {
    if (!lic || typeof lic.code !== "string") return null;
    const res = await LIC.verify(CFG.licensePublicKey, lic.code, PLAN_IDS);
    if (!res.ok) return null;
    return { plan: res.plan, expires: res.expires, id: res.id, code: res.code };
  }

  /** Al cargar: re-verifica la firma de la licencia guardada. Si falta el código
   *  o la firma falla, se trata como sin plan (el resto de datos no se toca). */
  async function verifyStoredLicense() {
    const lic = state.license;
    if (!lic) { licenseVerified = false; return false; }
    const codeAtStart = lic.code;
    const ok = await verifiedLicense(lic);
    if (!state.license || state.license.code !== codeAtStart) return licenseVerified; // se activó otro código mientras tanto
    if (ok) {
      state.license = ok; // manda lo firmado, no lo que hubiera editado en el almacenamiento
      licenseVerified = true;
    } else {
      state.license = null;
      licenseVerified = false;
    }
    save();
    return licenseVerified;
  }

  function fmtDate(iso) {
    return new Date(iso + "T12:00:00").toLocaleDateString(state.lang, { day: "numeric", month: "long", year: "numeric" });
  }

  function money(v) {
    return Number(v).toLocaleString(state.lang, { style: "currency", currency: CFG.currency });
  }

  const planName = (id) => t({ free: "planFree", month: "planMonth", quarter: "planQuarter", year: "planYear" }[id] || "planFree");

  function lockedCard() {
    return '<div class="card locked"><div class="lock">🔒</div><h2>' + esc(t("locked")) + '</h2><p class="muted">' +
      esc(t("lockedText")) + '</p><button class="btn" type="button" data-goto="plans">' + esc(t("seePlans")) + "</button></div>";
  }

  function bindGoto(root) {
    root.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => show(b.dataset.goto)));
  }

  function openModal(title, body, showPlans) {
    $("modalTitle").textContent = title;
    $("modalBody").textContent = body;
    $("modalPlans").hidden = !showPlans;
    const d = $("modal");
    if (d.showModal) { if (!d.open) d.showModal(); } else alert(title + "\n\n" + body);
  }

  /**
   * Comprueba el plan: pasa a Gratis si ha caducado (sin cobros).
   * El aviso es una tarjeta en la pantalla principal, sin ventana que bloquee.
   */
  function checkPlan() {
    const lic = state.license;
    if (!lic || !licenseVerified) return; // aún sin verificar la firma: ni avisos ni caducidad
    if (LIC.daysLeft(lic.expires) <= 0) {
      state.lastLicense = lic;
      state.license = null;
      save();
      renderBanner();
      if (currentView !== "welcome") render(currentView);
      return;
    }
    renderBanner();
  }

  // Tarjeta de aviso: tramos de CFG.warnDays (10/5/1) días y caducado (máx. 14 días).
  // «Ahora no» la esconde hasta el siguiente tramo; nunca en bienvenida ni en Planes.
  let noticeKey = "";
  function renderBanner() {
    const banner = $("planBanner");
    let lic = null, notice = null;
    if (licenseVerified && state.license) { lic = state.license; notice = LIC.noticeFor(lic.expires, Date.now(), CFG.warnDays); }
    else if (state.lastLicense && !state.license) { lic = state.lastLicense; notice = LIC.noticeFor(lic.expires, Date.now(), CFG.warnDays); }
    const key = lic && notice ? lic.id + ":card:" + notice.band : "";
    const show_ = !!(notice && notice.band !== null && !state.notices[key] &&
      currentView === "today" && state.profile);
    banner.hidden = !show_;
    noticeKey = show_ ? key : "";
    if (!show_) return;
    $("planBannerTitle").textContent = "⏰ " + (notice.band === 0 ? t("noticeExpiredTitle")
      : notice.days === 0 ? t("noticeToday")
      : notice.days === 1 ? t("noticeTomorrow")
      : fmt(t("noticeDays"), { days: notice.days }));
    $("planBannerText").textContent = notice.band === 0 ? t("noticeExpiredBody")
      : fmt(t("noticeBody"), { date: fmtDate(lic.expires) });
  }

  function renderPlans() {
    const lic = state.license && isPremium() ? state.license : null;
    $("planStatus").innerHTML = "<h2>" + esc(t("currentPlan")) + ": <strong>" + esc(lic ? planName(lic.plan) : planName("free")) + "</strong></h2><p>" +
      esc(lic ? fmt(t("activeUntil"), { date: fmtDate(lic.expires), days: LIC.daysLeft(lic.expires) }) : t("freeActive")) + "</p>" +
      '<p class="muted small">' + esc(t("noAutoRenew")) + "</p>" +
      (lic ? '<button class="btn ghost" type="button" id="icsBtn">📅 ' + esc(t("addReminder")) + "</button>" : "") +
      (lic && typeof lic.code === "string" ? ' <button class="btn ghost" type="button" id="copyCodeBtn">🔑 ' + esc(t("copyCode")) + '</button><p class="muted small">' + esc(t("copyCodeHelp")) + "</p>" : "");
    if (lic) $("icsBtn").addEventListener("click", () => downloadIcs(lic));
    if (lic && typeof lic.code === "string") $("copyCodeBtn").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(lic.code); toast(t("copied")); }
      catch (e) { prompt(t("copyCode"), lic.code); }
    });

    const li = (arr) => "<ul>" + arr.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>";
    let html = '<div class="card plan' + (lic ? "" : " current") + '"><h2>' + esc(planName("free")) + '</h2><div class="price">' + money(0) + "</div>" + li(t("featFree")) + "</div>";
    PLAN_IDS.forEach((id) => {
      const pl = CFG.plans[id];
      html += '<div class="card plan' + (lic && lic.plan === id ? " current" : "") + '">' +
        (id === "year" ? '<span class="badge">−' + Math.round((1 - pl.price / (CFG.plans.month.price * 12)) * 100) + "%</span>" : "") +
        "<h2>" + esc(planName(id)) + '</h2><div class="price">' + money(pl.price) + '</div><div class="per">' + esc(t("perPlan")) + " · " +
        esc(fmt(t("planDays"), { days: pl.days })) + "</div>" + li(t("featPremium")) +
        fallbackLink(id) +
        "</div>";
    });
    $("planCards").innerHTML = html;
    $("payNote").textContent = AUTO ? t("payAutoNote") + " " + t("recoverHelp") : t("payNote");
    $("payContact").textContent = CFG.contactEmail ? fmt(t("payContact"), { email: CFG.contactEmail }) : "";
  }

  // ---------- Pago automático con Stripe ----------
  // El enlace de pago de Stripe devuelve al cliente a la app con #paid=<id de la compra>.
  // Un servidor (worker/meniora-pagos.mjs) comprueba la compra con Stripe y firma el código.
  const AUTO = !!(CFG.checkout && CFG.checkout.licenseApi);
  const SESSION_RE = /^cs_(live|test)_[A-Za-z0-9]{10,200}$/;
  const PENDING_KEY = "meniora.pendingPayment";
  let claiming = false;

  function pending(id) {
    try {
      if (id === undefined) return localStorage.getItem(PENDING_KEY) || "";
      if (id) localStorage.setItem(PENDING_KEY, id); else localStorage.removeItem(PENDING_KEY);
    } catch (e) { /* almacenamiento no disponible */ }
    return id || "";
  }

  /** Pide al servidor el código de una compra y lo activa. Reintenta si falla la red. */
  async function claimLicense(sessionId) {
    if (claiming) return false;
    claiming = true;
    const msg = $("codeMsg");
    pending(sessionId); // se guarda hasta tener respuesta definitiva: si se cierra la app, se reintenta al volver
    // Si ya hay Premium, su código firmado va al servidor para que los días
    // nuevos se sumen a los que quedan en vez de perderlos al renovar pronto.
    if (state.license && !licenseVerified) await verifyStoredLicense();
    const currentCode = licenseVerified && state.license ? state.license.code : "";
    msg.textContent = t("payProcessing");
    toast(t("payProcessing"));
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(CFG.checkout.licenseApi.replace(/\/$/, "") + "/license", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(currentCode ? { sessionId, currentCode } : { sessionId })
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.code) {
            pending("");
            msg.textContent = "";
            return await activateCode(data.code);
          }
          if (res.status >= 400 && res.status < 500) {
            // Respuesta definitiva: la compra no existe, no está pagada, se devolvió o no es de un plan.
            pending("");
            msg.textContent = t("payRejected") + (CFG.contactEmail ? " " + CFG.contactEmail : "");
            return false;
          }
        } catch (e) { /* red: reintentar */ }
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
      msg.textContent = t("payClaimFail") + (CFG.contactEmail ? " " + CFG.contactEmail : "");
      return false;
    } finally {
      claiming = false;
    }
  }

  /** Vuelta desde Stripe tras pagar. */
  function handlePaid(sessionId) {
    show("plans");
    if (AUTO && SESSION_RE.test(sessionId)) claimLicense(sessionId);
    else {
      $("codeMsg").textContent = t("payReceivedManual");
      toast(t("payReceivedManual"));
    }
  }

  function fallbackLink(id) {
    const link = CFG.paymentLinks[id];
    return link
      ? '<a class="btn" href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(fmt(t("buy"), { price: money(CFG.plans[id].price) })) + "</a>"
      : '<button class="btn" type="button" disabled>' + esc(t("payUnavailable")) + "</button>";
  }

  async function activateCode(code) {
    const msg = $("codeMsg");
    const res = await LIC.verify(CFG.licensePublicKey, code, PLAN_IDS);
    if (!res.ok) {
      const m = res.reason === "nokey" ? t("codeNoKey") : t("codeInvalid");
      msg.textContent = m;
      toast(m);
      return false;
    }
    // Si había una licencia guardada aún sin verificar (recién abierta la app),
    // verifícala antes de comparar caducidades para no pisar un plan más largo.
    if (state.license && !licenseVerified) await verifyStoredLicense();
    if (LIC.daysLeft(res.expires) <= 0) {
      msg.textContent = fmt(t("codeExpired"), { date: fmtDate(res.expires) });
      toast(msg.textContent);
      return false;
    }
    if (state.license && isPremium() && state.license.expires > res.expires) {
      msg.textContent = fmt(t("codeOlder"), { date: fmtDate(state.license.expires) });
      return false;
    }
    state.license = { plan: res.plan, expires: res.expires, id: res.id, code: res.code };
    licenseVerified = true; // firma recién verificada: Premium inmediato
    save();
    msg.textContent = "";
    $("codeInput").value = "";
    toast(fmt(t("activated"), { date: fmtDate(res.expires) }));
    render(currentView);
    checkPlan();
    return true;
  }

  function downloadIcs(lic) {
    const [y, m, d] = lic.expires.split("-").map(Number);
    const stamp = (dt) => dt.getFullYear() + String(dt.getMonth() + 1).padStart(2, "0") + String(dt.getDate()).padStart(2, "0");
    const end = new Date(y, m - 1, d);
    const next = new Date(y, m - 1, d + 1);
    const escIcs = (x) => String(x).replace(/[\;,]/g, (c) => "\\" + c);
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Meniora//ES", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      "UID:" + lic.id + "@meniora", "DTSTAMP:" + stamp(new Date()) + "T000000Z",
      "DTSTART;VALUE=DATE:" + stamp(end), "DTEND;VALUE=DATE:" + stamp(next),
      "SUMMARY:" + escIcs(fmt(t("reminderTitle"), { date: fmtDate(lic.expires) })),
      "DESCRIPTION:" + escIcs(t("reminderBody")),
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-P3D", "DESCRIPTION:" + escIcs(t("warnTitle")), "END:VALARM",
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-P7D", "DESCRIPTION:" + escIcs(t("warnTitle")), "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "meniora-plan.ics";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- Exportar / importar ----------
  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "meniora-" + todayKey() + ".json";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result);
        const clean = sanitize(data);
        if (!clean) throw new Error("bad");
        // La licencia importada solo vale si su firma verifica; si no, se importa
        // todo lo demás y se conserva el plan pagado que ya hubiera en este móvil.
        const imported = await verifiedLicense(clean.license);
        if (imported) {
          clean.license = imported;
          licenseVerified = true;
        } else {
          const current = licenseVerified ? state.license : await verifiedLicense(state.license);
          clean.license = current || null;
          licenseVerified = !!current;
        }
        state = clean;
        save();
        recompute();
        applyI18n();
        toast(t("imported"));
        show(state.profile ? "today" : "profile");
      } catch (e) {
        toast(t("importError"));
      }
    };
    reader.readAsText(file);
  }

  // ---------- Eventos ----------
  function setLang(lang) {
    if (!I18N[lang]) return;
    state.lang = lang;
    save();
    applyI18n();
    render(currentView);
  }

  function bind() {
    const laterBtn = $("planBannerLater");
    if (laterBtn) laterBtn.addEventListener("click", () => {
      if (noticeKey) { state.notices[noticeKey] = true; save(); }
      renderBanner();
    });
    const reloadBtn = $("reloadBtn");
    if (reloadBtn) reloadBtn.addEventListener("click", () => location.reload());
    $("startBtn").addEventListener("click", () => show(state.profile ? "today" : "profile"));
    document.querySelectorAll(".langSelect").forEach((s) => s.addEventListener("change", (e) => setLang(e.target.value)));
    document.querySelectorAll(".tabbar button").forEach((b) => b.addEventListener("click", () => show(b.dataset.view)));

    $("profileForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const p = readProfileForm();
      const errors = C.validateProfile(p);
      if (errors.length) { $("profileError").textContent = t("invalid"); return; }
      $("profileError").textContent = "";
      const first = !state.profile;
      state.profile = p;
      if (!state.weights.some((w) => w.date === todayKey())) {
        state.weights.push({ date: todayKey(), kg: p.weight });
      } else {
        state.weights = state.weights.map((w) => (w.date === todayKey() ? { date: w.date, kg: p.weight } : w));
      }
      save();
      recompute();
      renderProfile();
      toast(t("saved"));
      if (first) $("results").scrollIntoView({ behavior: "smooth" });
    });

    $("quickWeightForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (addWeight(todayKey(), Number($("quickWeight").value))) {
        $("quickWeight").value = "";
        toast("✓ " + t("navProgress"));
        renderToday();
      }
    });

    $("weightForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (addWeight($("weightDate").value, Number($("weightValue").value))) {
        $("weightValue").value = "";
        renderProgress();
      }
    });

    bindGoto(document);
    $("codeForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const v = $("codeInput").value.trim();
      // Con pago automático, el identificador de una compra de Stripe (cs_live_…) recupera el código.
      if (AUTO && SESSION_RE.test(v)) claimLicense(v);
      else activateCode(v);
    });
    $("modalOk").addEventListener("click", () => $("modal").close());
    $("modalPlans").addEventListener("click", () => { $("modal").close(); show("plans"); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) checkPlan(); });
    setInterval(checkPlan, 60000);

    $("shopReset").addEventListener("click", () => { state.shop = {}; save(); renderShop(); });
    $("shopCopy").addEventListener("click", async () => {
      const text = t("shopTitle") + "\n" + shopItems().map((it) => "- " + foodName(it.id) + ": " + qtyLabel(it.id, it.qty)).join("\n");
      try {
        if (navigator.share) await navigator.share({ title: "Meniora", text });
        else { await navigator.clipboard.writeText(text); toast(t("copied")); }
      } catch (err) { /* cancelado por el usuario */ }
    });

    $("exportBtn").addEventListener("click", exportData);
    $("importFile").addEventListener("change", (e) => { if (e.target.files[0]) importData(e.target.files[0]); e.target.value = ""; });
    $("resetBtn").addEventListener("click", () => {
      if (!confirm(t("confirmReset"))) return;
      const lang = state.lang, license = state.license, notices = state.notices;
      state = defaultState();
      state.lang = lang;
      state.license = license; // el plan pagado se conserva
      state.notices = notices;
      save();
      recompute();
      $("profileForm").reset();
      show("welcome");
    });

    // Instalación (PWA)
    let deferred = null;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferred = e;
      $("installBtn").hidden = false;
    });
    $("installBtn").addEventListener("click", async () => {
      if (!deferred) return;
      deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      $("installBtn").hidden = true;
    });
    window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; });
  }

  // ---------- Red de seguridad ante errores ----------
  // Si algo falla, se muestra un aviso con "Recargar" en lugar de una pantalla rota.
  // Los datos nunca se borran automáticamente.
  function showCrash() {
    const el = $("crash");
    if (el) el.hidden = false;
  }
  window.addEventListener("error", (e) => {
    if (!e.filename || e.filename.indexOf(location.origin) === 0) showCrash();
  });
  window.addEventListener("unhandledrejection", showCrash);

  // ---------- Inicio ----------
  try {
    recompute();
  } catch (e) {
    // Perfil incompatible tras una actualización: se pide de nuevo, sin borrar nada más.
    state.profile = null;
    recompute();
  }
  applyI18n();
  bind();
  save(); // normaliza los datos guardados y crea la copia de seguridad
  function activateFromHash() {
    const h = location.hash.replace("#", "");
    // Vuelta desde Stripe: ?paid=<id> (o #paid=<id>).
    let paid = h.indexOf("paid=") === 0 ? decodeURIComponent(h.slice("paid=".length)) : "";
    try { paid = paid || new URLSearchParams(location.search).get("paid") || ""; } catch (e) { /* ignorar */ }
    if (paid) {
      // Se quita de la dirección para no repetirlo al recargar (queda guardado como pendiente).
      try { history.replaceState(null, "", location.pathname + "#plans"); } catch (e) { /* ignorar */ }
      handlePaid(paid.trim());
      return true;
    }
    if (h.indexOf("activate=") !== 0) return false;
    const code = decodeURIComponent(h.slice("activate=".length));
    show("plans");
    $("codeInput").value = code;
    activateCode(code);
    return true;
  }
  window.addEventListener("hashchange", activateFromHash);

  const hash = location.hash.replace("#", "");
  if (activateFromHash()) {
    /* activado desde enlace */
  } else if (AUTO && pending()) {
    // Una compra quedó a medias (sin conexión o app cerrada): se termina de activar.
    show("plans");
    claimLicense(pending());
  } else if (state.profile) show(VIEWS.includes(hash) && hash !== "welcome" ? hash : "today");
  else show("welcome");
  checkPlan();
  // Re-verifica la firma del código guardado: hasta que termina, Premium está
  // apagado; al terminar se repinta la vista y se comprueba la caducidad.
  verifyStoredLicense().then(() => {
    renderBanner();
    if (currentView !== "welcome") render(currentView);
    checkPlan();
  }).catch(() => { licenseVerified = false; });

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
