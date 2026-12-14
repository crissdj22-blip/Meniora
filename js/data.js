/* Meniora — base de datos nutricional y plantillas de menú.
 * Valores aproximados por 100 g (fuente de referencia: USDA FoodData Central).
 * kcal, p = proteína, c = carbohidratos, f = grasa (g).
 * unit: gramos por unidad (para alimentos que se cuentan por piezas).
 * veg: verdura "libre" que no se escala con las calorías.
 */
(function (root) {
  const FOODS = {
    yogurt:   { kcal: 63,  p: 5.3, c: 7,   f: 1.6, name: { es: "Yogur natural", ro: "Iaurt natural", en: "Plain yogurt" } },
    oats:     { kcal: 379, p: 13,  c: 68,  f: 6.5, name: { es: "Copos de avena", ro: "Fulgi de ovăz", en: "Rolled oats" } },
    banana:   { kcal: 89,  p: 1.1, c: 23,  f: 0.3, name: { es: "Plátano", ro: "Banană", en: "Banana" } },
    apple:    { kcal: 52,  p: 0.3, c: 14,  f: 0.2, name: { es: "Manzana", ro: "Măr", en: "Apple" } },
    orange:   { kcal: 47,  p: 0.9, c: 12,  f: 0.1, name: { es: "Naranja", ro: "Portocală", en: "Orange" } },
    berries:  { kcal: 32,  p: 0.7, c: 7.7, f: 0.3, name: { es: "Fresas", ro: "Căpșuni", en: "Strawberries" } },
    chicken:  { kcal: 165, p: 31,  c: 0,   f: 3.6, name: { es: "Pechuga de pollo (cocida)", ro: "Piept de pui (gătit)", en: "Chicken breast (cooked)" } },
    turkey:   { kcal: 135, p: 30,  c: 0,   f: 1,   name: { es: "Pechuga de pavo (cocida)", ro: "Piept de curcan (gătit)", en: "Turkey breast (cooked)" } },
    fish:     { kcal: 105, p: 23,  c: 0,   f: 0.9, name: { es: "Pescado blanco al horno", ro: "Pește alb la cuptor", en: "Baked white fish" } },
    salmon:   { kcal: 208, p: 20,  c: 0,   f: 13,  name: { es: "Salmón", ro: "Somon", en: "Salmon" } },
    tuna:     { kcal: 116, p: 26,  c: 0,   f: 0.8, name: { es: "Atún al natural", ro: "Ton în suc propriu", en: "Tuna in water" } },
    egg:      { kcal: 143, p: 12.6,c: 0.7, f: 9.5, unit: 50, name: { es: "Huevo", ro: "Ou", en: "Egg" } },
    cottage:  { kcal: 98,  p: 11,  c: 3.4, f: 4.3, name: { es: "Queso fresco batido", ro: "Brânză de vaci", en: "Cottage cheese" } },
    milk:     { kcal: 47,  p: 3.4, c: 4.8, f: 1.5, name: { es: "Leche semidesnatada", ro: "Lapte semidegresat", en: "Semi-skimmed milk" } },
    rice:     { kcal: 365, p: 7.1, c: 80,  f: 0.7, name: { es: "Arroz (crudo)", ro: "Orez (crud)", en: "Rice (raw)" } },
    pasta:    { kcal: 348, p: 15,  c: 70,  f: 2.5, name: { es: "Pasta integral (cruda)", ro: "Paste integrale (crude)", en: "Wholewheat pasta (raw)" } },
    potato:   { kcal: 77,  p: 2,   c: 17,  f: 0.1, name: { es: "Patata", ro: "Cartofi", en: "Potatoes" } },
    bread:    { kcal: 247, p: 13,  c: 41,  f: 3.4, name: { es: "Pan integral", ro: "Pâine integrală", en: "Wholegrain bread" } },
    lentils:  { kcal: 116, p: 9,   c: 20,  f: 0.4, name: { es: "Lentejas (cocidas)", ro: "Linte (fiartă)", en: "Lentils (cooked)" } },
    chickpeas:{ kcal: 164, p: 8.9, c: 27,  f: 2.6, name: { es: "Garbanzos (cocidos)", ro: "Năut (fiert)", en: "Chickpeas (cooked)" } },
    almonds:  { kcal: 579, p: 21,  c: 22,  f: 50,  name: { es: "Almendras", ro: "Migdale", en: "Almonds" } },
    avocado:  { kcal: 160, p: 2,   c: 8.5, f: 14.7,name: { es: "Aguacate", ro: "Avocado", en: "Avocado" } },
    oil:      { kcal: 884, p: 0,   c: 0,   f: 100, name: { es: "Aceite de oliva", ro: "Ulei de măsline", en: "Olive oil" } },
    broccoli: { kcal: 34,  p: 2.8, c: 7,   f: 0.4, veg: true, name: { es: "Brócoli", ro: "Broccoli", en: "Broccoli" } },
    lettuce:  { kcal: 15,  p: 1.4, c: 2.9, f: 0.2, veg: true, name: { es: "Lechuga", ro: "Salată verde", en: "Lettuce" } },
    tomato:   { kcal: 18,  p: 0.9, c: 3.9, f: 0.2, veg: true, name: { es: "Tomate", ro: "Roșii", en: "Tomatoes" } },
    carrot:   { kcal: 41,  p: 0.9, c: 10,  f: 0.2, veg: true, name: { es: "Zanahoria", ro: "Morcovi", en: "Carrots" } },
    cucumber: { kcal: 15,  p: 0.7, c: 3.6, f: 0.1, veg: true, name: { es: "Pepino", ro: "Castraveți", en: "Cucumber" } },
    pepper:   { kcal: 31,  p: 1,   c: 6,   f: 0.3, veg: true, name: { es: "Pimiento", ro: "Ardei gras", en: "Bell pepper" } },
    spinach:  { kcal: 23,  p: 2.9, c: 3.6, f: 0.4, veg: true, name: { es: "Espinacas", ro: "Spanac", en: "Spinach" } },
    zucchini: { kcal: 17,  p: 1.2, c: 3.1, f: 0.3, veg: true, name: { es: "Calabacín", ro: "Dovlecel", en: "Zucchini" } }
  };

  // Plantillas base (~1600 kcal). Cantidades en gramos; para "egg", en unidades.
  // Días: 0 = lunes ... 6 = domingo. Comidas: desayuno, merienda, comida, cena.
  const WEEK = [
    [ // Lunes (menú original de la app)
      [["yogurt", 200], ["oats", 50], ["banana", 100]],
      [["apple", 150], ["almonds", 15]],
      [["chicken", 150], ["rice", 70], ["broccoli", 200], ["oil", 10]],
      [["egg", 2], ["potato", 200], ["lettuce", 100], ["oil", 5]]
    ],
    [ // Martes
      [["egg", 2], ["bread", 60], ["tomato", 150]],
      [["yogurt", 200], ["apple", 150]],
      [["chicken", 150], ["potato", 250], ["carrot", 150], ["oil", 10]],
      [["tuna", 100], ["rice", 70], ["lettuce", 150], ["oil", 5]]
    ],
    [ // Miércoles
      [["yogurt", 200], ["oats", 50], ["apple", 150]],
      [["banana", 100], ["almonds", 15]],
      [["turkey", 150], ["rice", 70], ["broccoli", 200], ["oil", 10]],
      [["fish", 150], ["potato", 200], ["lettuce", 100], ["oil", 5]]
    ],
    [ // Jueves
      [["milk", 250], ["oats", 50], ["berries", 150]],
      [["cottage", 150], ["orange", 150]],
      [["lentils", 250], ["carrot", 100], ["pepper", 100], ["oil", 10]],
      [["egg", 2], ["bread", 50], ["spinach", 150], ["tomato", 100]]
    ],
    [ // Viernes
      [["bread", 60], ["avocado", 50], ["egg", 1], ["tomato", 100]],
      [["yogurt", 200], ["berries", 150]],
      [["pasta", 80], ["tuna", 100], ["tomato", 150], ["oil", 10]],
      [["chicken", 130], ["zucchini", 200], ["pepper", 100], ["oil", 5]]
    ],
    [ // Sábado
      [["yogurt", 200], ["oats", 40], ["banana", 100], ["almonds", 10]],
      [["apple", 150]],
      [["salmon", 130], ["potato", 200], ["broccoli", 150], ["oil", 5]],
      [["chickpeas", 150], ["cucumber", 150], ["tomato", 150], ["oil", 10]]
    ],
    [ // Domingo
      [["egg", 2], ["bread", 60], ["pepper", 100]],
      [["cottage", 150], ["berries", 150]],
      [["turkey", 150], ["pasta", 70], ["spinach", 150], ["oil", 10]],
      [["fish", 150], ["rice", 60], ["zucchini", 200], ["oil", 5]]
    ]
  ];

  // Nombre de plato de cada comida (mismo orden que WEEK: día y comida).
  const DISHES = [
    [ // Lunes
      { es: "Bol de yogur con avena y plátano", ro: "Bol de iaurt cu ovăz și banană", en: "Yogurt bowl with oats and banana" },
      { es: "Manzana con almendras", ro: "Măr cu migdale", en: "Apple with almonds" },
      { es: "Pollo a la plancha con arroz y brócoli", ro: "Pui la grătar cu orez și broccoli", en: "Grilled chicken with rice and broccoli" },
      { es: "Tortilla de patata con ensalada verde", ro: "Omletă de cartofi cu salată verde", en: "Potato omelette with green salad" }
    ],
    [ // Martes
      { es: "Huevos revueltos con pan integral y tomate", ro: "Ouă jumări cu pâine integrală și roșii", en: "Scrambled eggs with wholegrain bread and tomato" },
      { es: "Yogur con manzana", ro: "Iaurt cu măr", en: "Yogurt with apple" },
      { es: "Pollo al horno con patata y zanahoria", ro: "Pui la cuptor cu cartofi și morcovi", en: "Baked chicken with potato and carrot" },
      { es: "Arroz con atún y ensalada", ro: "Orez cu ton și salată", en: "Rice with tuna and salad" }
    ],
    [ // Miércoles
      { es: "Bol de yogur con avena y manzana", ro: "Bol de iaurt cu ovăz și măr", en: "Yogurt bowl with oats and apple" },
      { es: "Plátano con almendras", ro: "Banană cu migdale", en: "Banana with almonds" },
      { es: "Pavo a la plancha con arroz y brócoli", ro: "Curcan la grătar cu orez și broccoli", en: "Grilled turkey with rice and broccoli" },
      { es: "Pescado blanco al horno con patata y ensalada", ro: "Pește alb la cuptor cu cartofi și salată", en: "Baked white fish with potato and salad" }
    ],
    [ // Jueves
      { es: "Gachas de avena con leche y fresas", ro: "Terci de ovăz cu lapte și căpșuni", en: "Oat porridge with milk and strawberries" },
      { es: "Queso fresco batido con naranja", ro: "Brânză de vaci cu portocală", en: "Cottage cheese with orange" },
      { es: "Lentejas guisadas con verduras", ro: "Linte gătită cu legume", en: "Stewed lentils with vegetables" },
      { es: "Huevos con espinacas, tomate y pan integral", ro: "Ouă cu spanac, roșii și pâine integrală", en: "Eggs with spinach, tomato and wholegrain bread" }
    ],
    [ // Viernes
      { es: "Tostada integral con aguacate y huevo", ro: "Pâine integrală prăjită cu avocado și ou", en: "Wholegrain toast with avocado and egg" },
      { es: "Yogur con fresas", ro: "Iaurt cu căpșuni", en: "Yogurt with strawberries" },
      { es: "Pasta integral con atún y tomate", ro: "Paste integrale cu ton și roșii", en: "Wholewheat pasta with tuna and tomato" },
      { es: "Pollo salteado con calabacín y pimiento", ro: "Pui sotat cu dovlecel și ardei gras", en: "Stir-fried chicken with zucchini and pepper" }
    ],
    [ // Sábado
      { es: "Bol de yogur con avena, plátano y almendras", ro: "Bol de iaurt cu ovăz, banană și migdale", en: "Yogurt bowl with oats, banana and almonds" },
      { es: "Manzana", ro: "Măr", en: "Apple" },
      { es: "Salmón al horno con patata y brócoli", ro: "Somon la cuptor cu cartofi și broccoli", en: "Baked salmon with potato and broccoli" },
      { es: "Ensalada de garbanzos con pepino y tomate", ro: "Salată de năut cu castraveți și roșii", en: "Chickpea salad with cucumber and tomato" }
    ],
    [ // Domingo
      { es: "Huevos revueltos con pimiento y pan integral", ro: "Ouă jumări cu ardei gras și pâine integrală", en: "Scrambled eggs with pepper and wholegrain bread" },
      { es: "Queso fresco batido con fresas", ro: "Brânză de vaci cu căpșuni", en: "Cottage cheese with strawberries" },
      { es: "Pasta integral con pavo y espinacas", ro: "Paste integrale cu curcan și spanac", en: "Wholewheat pasta with turkey and spinach" },
      { es: "Pescado blanco con arroz y calabacín", ro: "Pește alb cu orez și dovlecel", en: "White fish with rice and zucchini" }
    ]
  ];

  root.SS_DATA = { FOODS, WEEK, DISHES };
  if (typeof module !== "undefined") module.exports = root.SS_DATA;
})(typeof globalThis !== "undefined" ? globalThis : this);
