/* SlimSmart AI — interfaz y estado de la app. */
(function () {
  "use strict";
  const C = window.SS_CALC;
  const I18N = window.SS_I18N;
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
      shop: {}     // { foodId: true }
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return Object.assign(defaultState(), JSON.parse(raw));
    } catch (e) { /* datos corruptos: empezar de cero */ }
    return defaultState();
  }

  let state = load();
  const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(state));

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
  const VIEWS = ["welcome", "today", "plan", "shop", "progress", "profile"];
  let currentView = "welcome";

  function show(view) {
    if (view !== "welcome" && view !== "profile" && !state.profile) view = "profile";
    currentView = view;
    VIEWS.forEach((v) => { $("view-" + v).hidden = v !== view; });
    $("tabbar").hidden = view === "welcome";
    document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    render(view);
    window.scrollTo(0, 0);
    if (view !== "welcome") history.replaceState(null, "", "#" + view);
  }

  function render(view) {
    ({ today: renderToday, plan: renderPlan, shop: renderShop, progress: renderProgress, profile: renderProfile }[view] || (() => {}))();
  }

  // ---------- Hoy ----------
  function renderToday() {
    const di = weekdayIndex();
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
        "<ul>" + meal.map(([id, q]) => "<li><span>" + esc(foodName(id)) + '</span><span class="q">' + qtyLabel(id, q) + "</span></li>").join("") + "</ul>";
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
    if (eatenKcal > 0) {
      tips.push(remaining >= 0
        ? (eaten.every(Boolean) ? t("coachDone") : fmt(t("coachLeft"), { kcal: nf(remaining) }))
        : fmt(t("coachOver"), { kcal: nf(-remaining) }));
    }
    if (n < goal) tips.push(fmt(t("coachWater"), { n, goal }));
    const ws = sortedWeights();
    if (ws.length >= 2) {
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

  function renderPlan() {
    $("planIntro").textContent = fmt(t("planIntro"), { kcal: nf(summary.target) });
    const tabs = $("dayTabs");
    tabs.innerHTML = "";
    t("days").forEach((name, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", i === selectedDay ? "true" : "false");
      b.textContent = name;
      b.addEventListener("click", () => { selectedDay = i; renderPlan(); });
      tabs.appendChild(b);
    });

    const day = week[selectedDay];
    const tot = C.sumDay(day);
    let html = '<div class="card"><h2>' + esc(t("days")[selectedDay]) + "</h2>";
    day.forEach((meal, i) => {
      const s = C.sumMeal(meal);
      html += '<div class="meal"><div class="meal-head"><h3>' + esc(t("meals")[i]) + '</h3><span class="kcal">' + nf(s.kcal) + " kcal</span></div><ul>" +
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
    $("chartWrap").innerHTML = ws.length >= 2 ? chartSvg(ws) : "";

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

  // ---------- Exportar / importar ----------
  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "slimsmart-" + todayKey() + ".json";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (typeof data !== "object" || data === null || !Array.isArray(data.weights || [])) throw new Error("bad");
        if (data.profile && C.validateProfile(data.profile).length) throw new Error("bad");
        state = Object.assign(defaultState(), data);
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

    $("shopReset").addEventListener("click", () => { state.shop = {}; save(); renderShop(); });
    $("shopCopy").addEventListener("click", async () => {
      const text = t("shopTitle") + "\n" + shopItems().map((it) => "- " + foodName(it.id) + ": " + qtyLabel(it.id, it.qty)).join("\n");
      try {
        if (navigator.share) await navigator.share({ title: "SlimSmart AI", text });
        else { await navigator.clipboard.writeText(text); toast(t("copied")); }
      } catch (err) { /* cancelado por el usuario */ }
    });

    $("exportBtn").addEventListener("click", exportData);
    $("importFile").addEventListener("change", (e) => { if (e.target.files[0]) importData(e.target.files[0]); e.target.value = ""; });
    $("resetBtn").addEventListener("click", () => {
      if (!confirm(t("confirmReset"))) return;
      const lang = state.lang;
      state = defaultState();
      state.lang = lang;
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

  // ---------- Inicio ----------
  recompute();
  applyI18n();
  bind();
  const hash = location.hash.replace("#", "");
  if (state.profile) show(VIEWS.includes(hash) && hash !== "welcome" ? hash : "today");
  else show("welcome");

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
