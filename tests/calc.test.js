// Ejecutar con: node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const C = require("../js/calc.js");

const base = { age: 35, weight: 90, height: 170, sex: "f", activity: 1.375, goal: "lose", target: 75 };

test("valida el perfil", () => {
  assert.deepStrictEqual(C.validateProfile(base), []);
  assert.ok(C.validateProfile({ ...base, age: 15 }).includes("age"));
  assert.ok(C.validateProfile({ ...base, weight: NaN }).includes("weight"));
  assert.ok(C.validateProfile({ ...base, activity: 3 }).includes("activity"));
});

test("Mifflin-St Jeor", () => {
  assert.strictEqual(Math.round(C.bmr(base)), 1627);
  assert.strictEqual(Math.round(C.bmr({ ...base, sex: "m" })), 1793);
});

test("déficit de 500 kcal y semanas estimadas", () => {
  const s = C.computePlan(base);
  assert.strictEqual(s.tdee, 2236);
  assert.strictEqual(s.target, 1740);
  assert.strictEqual(s.weeks, 34);
  assert.deepStrictEqual(s.warnings, []);
});

test("nunca baja del mínimo de calorías", () => {
  const s = C.computePlan({ age: 70, weight: 55, height: 150, sex: "f", activity: 1.2, goal: "lose", target: 50 });
  assert.ok(s.target >= 1200);
  assert.ok(s.warnings.includes("floorApplied"));
});

test("sin déficit si hay bajo peso", () => {
  const s = C.computePlan({ ...base, weight: 50, target: 45 });
  assert.strictEqual(s.effectiveGoal, "maintain");
  assert.ok(s.warnings.includes("underweight"));
  assert.ok(s.warnings.includes("targetTooLow"));
  assert.strictEqual(s.deficit, 0);
});

test("el menú se ajusta a las kcal objetivo (±12 %)", () => {
  for (const kcal of [1200, 1500, 1800, 2200, 2600]) {
    C.buildWeek(kcal).forEach((day) => {
      const k = C.sumDay(day).kcal;
      assert.ok(Math.abs(k - kcal) / kcal < 0.12, kcal + " → " + Math.round(k));
    });
  }
});

test("lista de la compra agrega toda la semana", () => {
  const week = C.buildWeek(1600);
  const list = C.shoppingList(week);
  const eggs = list.find((x) => x.id === "egg");
  assert.strictEqual(eggs.unit, "u");
  let sum = 0;
  week.forEach((d) => d.forEach((m) => m.forEach(([id, q]) => { if (id === "egg") sum += q; })));
  assert.strictEqual(eggs.qty, sum);
});
