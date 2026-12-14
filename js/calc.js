/* Meniora — lógica de cálculo (sin dependencias del navegador). */
(function (root) {
  const DATA = root.SS_DATA || (typeof require !== "undefined" ? require("./data.js") : null);
  const { FOODS, WEEK, DISHES } = DATA;

  const KCAL_PER_KG = 7700;      // energía aproximada de 1 kg de grasa corporal
  const DEFAULT_DEFICIT = 500;   // ≈ 0,45 kg/semana
  const MIN_KCAL = { f: 1200, m: 1500 };

  function validateProfile(p) {
    const errors = [];
    const num = (x) => typeof x === "number" && Number.isFinite(x);
    if (!num(p.age) || !Number.isInteger(p.age) || p.age < 18 || p.age > 100) errors.push("age");
    if (!num(p.weight) || p.weight < 30 || p.weight > 350) errors.push("weight");
    if (!num(p.height) || p.height < 100 || p.height > 250) errors.push("height");
    if (p.target != null && (!num(p.target) || p.target < 30 || p.target > 350)) errors.push("target");
    if (p.sex !== "f" && p.sex !== "m") errors.push("sex");
    if (![1.2, 1.375, 1.55, 1.725, 1.9].includes(p.activity)) errors.push("activity");
    if (!["lose", "maintain", "balanced"].includes(p.goal)) errors.push("goal");
    return errors;
  }

  function bmi(weight, height) {
    const m = height / 100;
    return weight / (m * m);
  }

  function bmiCategory(v) {
    if (v < 18.5) return "under";
    if (v < 25) return "normal";
    if (v < 30) return "over";
    return "obese";
  }

  /** Mifflin–St Jeor */
  function bmr(p) {
    return 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === "m" ? 5 : -161);
  }

  /**
   * Devuelve el resumen energético del perfil.
   * warnings: códigos de aviso para mostrar al usuario.
   */
  function computePlan(p) {
    const warnings = [];
    const b = bmr(p);
    const tdee = b * p.activity;
    const currentBmi = bmi(p.weight, p.height);
    let goal = p.goal;

    if (goal === "lose" && currentBmi < 18.5) {
      warnings.push("underweight");
      goal = "maintain";
    }
    if (goal === "lose" && p.target != null && p.target >= p.weight) {
      warnings.push("targetNotLower");
    }
    if (p.target != null && bmi(p.target, p.height) < 18.5) {
      warnings.push("targetTooLow");
    }

    let target = tdee;
    if (goal === "lose") {
      const floor = MIN_KCAL[p.sex];
      target = Math.max(tdee - DEFAULT_DEFICIT, floor);
      if (tdee - DEFAULT_DEFICIT < floor) warnings.push("floorApplied");
    }
    target = Math.round(target / 10) * 10;

    const deficit = Math.max(0, tdee - target);
    const kgPerWeek = (deficit * 7) / KCAL_PER_KG;
    let weeks = null;
    if (goal === "lose" && p.target != null && p.target < p.weight && kgPerWeek > 0) {
      weeks = Math.ceil((p.weight - p.target) / kgPerWeek);
    }

    // Reparto: 25 % proteína, 45 % carbohidratos, 30 % grasa
    const macros = {
      p: Math.round((target * 0.25) / 4),
      c: Math.round((target * 0.45) / 4),
      f: Math.round((target * 0.3) / 9)
    };

    return {
      bmr: Math.round(b),
      tdee: Math.round(tdee),
      target,
      deficit: Math.round(deficit),
      kgPerWeek: Math.round(kgPerWeek * 100) / 100,
      weeks,
      bmi: Math.round(currentBmi * 10) / 10,
      bmiCategory: bmiCategory(currentBmi),
      targetBmi: p.target != null ? Math.round(bmi(p.target, p.height) * 10) / 10 : null,
      water: Math.round((p.weight * 0.033) * 10) / 10, // litros/día orientativos
      effectiveGoal: goal,
      macros,
      warnings
    };
  }

  function itemNutrition(foodId, qty) {
    const f = FOODS[foodId];
    const grams = f.unit ? qty * f.unit : qty;
    const k = grams / 100;
    return {
      grams,
      kcal: f.kcal * k,
      p: f.p * k,
      c: f.c * k,
      f: f.f * k
    };
  }

  function sumMeal(items) {
    return items.reduce((acc, [id, q]) => {
      const n = itemNutrition(id, q);
      acc.kcal += n.kcal; acc.p += n.p; acc.c += n.c; acc.f += n.f;
      return acc;
    }, { kcal: 0, p: 0, c: 0, f: 0 });
  }

  function sumDay(meals) {
    return meals.reduce((acc, m) => {
      const s = sumMeal(m);
      acc.kcal += s.kcal; acc.p += s.p; acc.c += s.c; acc.f += s.f;
      return acc;
    }, { kcal: 0, p: 0, c: 0, f: 0 });
  }

  function roundQty(foodId, q) {
    const f = FOODS[foodId];
    if (f.unit) return Math.max(1, Math.round(q));
    if (foodId === "oil") return Math.max(5, Math.round(q / 5) * 5);
    return Math.max(10, Math.round(q / 10) * 10);
  }

  /**
   * Ajusta la plantilla de un día a las kcal objetivo.
   * Las verduras no se escalan (alimentos "libres"); el resto sí.
   */
  function scaleDay(template, targetKcal) {
    let fixed = 0, scalable = 0;
    template.forEach((meal) => meal.forEach(([id, q]) => {
      const kcal = itemNutrition(id, q).kcal;
      if (FOODS[id].veg) fixed += kcal; else scalable += kcal;
    }));
    let factor = (targetKcal - fixed) / scalable;
    factor = Math.min(2.5, Math.max(0.6, factor));
    return template.map((meal) => meal.map(([id, q]) => [id, FOODS[id].veg ? q : roundQty(id, q * factor)]));
  }

  function buildWeek(targetKcal) {
    return WEEK.map((day) => scaleDay(day, targetKcal));
  }

  /** Lista de la compra agregada para la semana (o los días indicados). */
  function shoppingList(week) {
    const totals = {};
    week.forEach((day) => day.forEach((meal) => meal.forEach(([id, q]) => {
      totals[id] = (totals[id] || 0) + q;
    })));
    return Object.keys(totals)
      .map((id) => ({ id, qty: totals[id], unit: FOODS[id].unit ? "u" : "g" }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  const API = {
    FOODS, WEEK, DISHES, validateProfile, bmi, bmiCategory, bmr, computePlan,
    itemNutrition, sumMeal, sumDay, scaleDay, buildWeek, shoppingList
  };
  root.SS_CALC = API;
  if (typeof module !== "undefined") module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
