// Built-in generic foods with household portions. Values per 100 g, rounded from USDA FoodData Central (SR Legacy / FNDDS).
// [name, kcal, protein, carbs, fat, fibre, "portion label:grams|..."]
const COMMON_FOODS_RAW = [
  // Vegetables
  ['Cucumber, with peel, raw', 15, 0.7, 3.6, 0.1, 0.5, '1 cup, sliced:119|1/2 cucumber:150|1 slice:7'],
  ['Tomato, raw', 18, 0.9, 3.9, 0.2, 1.2, '1 medium:123|1 slice:20|1 cup, chopped:180'],
  ['Cherry tomatoes', 18, 0.9, 3.9, 0.2, 1.2, '1 cup:149|1 tomato:17'],
  ['Lettuce, romaine', 17, 1.2, 3.3, 0.3, 2.1, '1 cup, shredded:47|1 leaf:6'],
  ['Mixed salad greens', 17, 1.5, 3, 0.2, 2, '1 cup:35|2 cups:70'],
  ['Spinach, raw', 23, 2.9, 3.6, 0.4, 2.2, '1 cup:30'],
  ['Spinach, cooked', 23, 3, 3.8, 0.3, 2.4, '1 cup:180|1/2 cup:90'],
  ['Kale, raw', 35, 2.9, 4.4, 1.5, 4.1, '1 cup, chopped:21'],
  ['Broccoli, raw', 34, 2.8, 6.6, 0.4, 2.6, '1 cup, chopped:91|1 floret:11'],
  ['Broccoli, cooked', 35, 2.4, 7.2, 0.4, 3.3, '1 cup:156|1/2 cup:78'],
  ['Cauliflower, raw', 25, 1.9, 5, 0.3, 2, '1 cup, chopped:107'],
  ['Carrot, raw', 41, 0.9, 9.6, 0.2, 2.8, '1 medium:61|1 baby carrot:10|1 cup, chopped:128'],
  ['Bell pepper, red, raw', 31, 1, 6, 0.3, 2.1, '1 medium:119|1 cup, chopped:149|1 strip:10'],
  ['Onion, raw', 40, 1.1, 9.3, 0.1, 1.7, '1 medium:110|1 cup, chopped:160|1 slice:14'],
  ['Celery, raw', 16, 0.7, 3, 0.2, 1.6, '1 stalk:40|1 cup, chopped:101'],
  ['Mushrooms, white, raw', 22, 3.1, 3.3, 0.3, 1, '1 cup, sliced:70|1 mushroom:18'],
  ['Zucchini, raw', 17, 1.2, 3.1, 0.3, 1, '1 medium:196|1 cup, sliced:113'],
  ['Green beans, cooked', 35, 1.9, 7.9, 0.3, 3.2, '1 cup:125'],
  ['Peas, green, cooked', 84, 5.4, 15.6, 0.2, 5.5, '1 cup:160|1/2 cup:80'],
  ['Corn, sweet, cooked', 96, 3.4, 21, 1.5, 2.4, '1 ear:90|1 cup:149'],
  ['Cabbage, raw', 25, 1.3, 5.8, 0.1, 2.5, '1 cup, shredded:70'],
  ['Asparagus, cooked', 22, 2.4, 4.1, 0.2, 2, '1 spear:15|1 cup:180'],
  ['Brussels sprouts, cooked', 36, 2.6, 7.1, 0.5, 2.6, '1 cup:156|1 sprout:21'],
  ['Avocado', 160, 2, 8.5, 14.7, 6.7, '1/2 avocado:68|1 avocado:136|1 slice:15'],
  ['Potato, baked, with skin', 93, 2.5, 21, 0.1, 2.2, '1 medium:173|1 small:138|1 large:299'],
  ['Potato, mashed (milk and butter)', 113, 1.9, 16.8, 4.2, 1.5, '1 cup:210|1/2 cup:105'],
  ['Sweet potato, baked', 90, 2, 20.7, 0.2, 3.3, '1 medium:114|1 cup:200'],
  ['Pickle, dill', 12, 0.5, 2.4, 0.2, 1, '1 spear:35|1 medium:65'],
  // Fruit
  ['Apple', 52, 0.3, 13.8, 0.2, 2.4, '1 medium:182|1 small:149|1 cup, sliced:109'],
  ['Banana', 89, 1.1, 22.8, 0.3, 2.6, '1 medium:118|1 small:101|1 large:136'],
  ['Orange', 47, 0.9, 11.8, 0.1, 2.4, '1 medium:131'],
  ['Clementine / mandarin', 47, 0.8, 12, 0.2, 1.7, '1 fruit:74'],
  ['Blueberries', 57, 0.7, 14.5, 0.3, 2.4, '1 cup:148|1/2 cup:74'],
  ['Strawberries', 32, 0.7, 7.7, 0.3, 2, '1 cup, halves:152|1 medium:12'],
  ['Raspberries', 52, 1.2, 11.9, 0.7, 6.5, '1 cup:123'],
  ['Grapes', 69, 0.7, 18.1, 0.2, 0.9, '1 cup:151|10 grapes:49'],
  ['Pear', 57, 0.4, 15.2, 0.1, 3.1, '1 medium:178'],
  ['Peach', 39, 0.9, 9.5, 0.3, 1.5, '1 medium:150'],
  ['Watermelon', 30, 0.6, 7.6, 0.2, 0.4, '1 cup, diced:152|1 wedge:286'],
  ['Cantaloupe', 34, 0.8, 8.2, 0.2, 0.9, '1 cup, diced:160'],
  ['Pineapple', 50, 0.5, 13.1, 0.1, 1.4, '1 cup, chunks:165'],
  ['Mango', 60, 0.8, 15, 0.4, 1.6, '1 cup, sliced:165|1 mango:207'],
  ['Kiwi', 61, 1.1, 14.7, 0.5, 3, '1 fruit:69'],
  ['Raisins', 299, 3.1, 79, 0.5, 3.7, '1 small box:43|1 tbsp:9'],
  ['Dates, medjool', 277, 1.8, 75, 0.2, 6.7, '1 date:24'],
  // Grains, bread, cereal
  ['Oats, rolled, dry', 379, 13.2, 67.7, 6.5, 10.1, '1/2 cup:40|1 cup:81'],
  ['Oatmeal, cooked with water', 71, 2.5, 12, 1.5, 1.7, '1 cup:234'],
  ['Rice, white, cooked', 130, 2.7, 28.2, 0.3, 0.4, '1 cup:158|1/2 cup:79'],
  ['Rice, brown, cooked', 123, 2.7, 25.6, 1, 1.6, '1 cup:195|1/2 cup:98'],
  ['Pasta, cooked', 158, 5.8, 30.9, 0.9, 1.8, '1 cup:140'],
  ['Pasta, whole wheat, cooked', 149, 6, 30, 1.7, 3.9, '1 cup:140'],
  ['Quinoa, cooked', 120, 4.4, 21.3, 1.9, 2.8, '1 cup:185'],
  ['Bread, white', 266, 7.6, 49, 3.3, 2.7, '1 slice:29'],
  ['Bread, whole wheat', 252, 12.4, 42.7, 3.5, 6, '1 slice:32'],
  ['Bagel, plain', 257, 10, 50.5, 1.6, 2.1, '1 medium:105'],
  ['English muffin', 235, 8, 46, 1.8, 2.7, '1 muffin:57'],
  ['Tortilla, flour', 304, 8, 50, 8, 3, '1 medium (8"):49|1 large (10"):72'],
  ['Pita, white', 275, 9.1, 55.7, 1.2, 2.2, '1 large:60'],
  ['Granola', 471, 10, 64, 20, 7, '1/2 cup:61|1/4 cup:30'],
  ['Corn flakes', 357, 7.5, 84, 0.4, 3.3, '1 cup:28'],
  ['Saltine crackers', 421, 9.5, 74, 8.6, 2.8, '1 cracker:3|5 crackers:15'],
  ['Popcorn, air-popped', 387, 12.9, 77.8, 4.5, 14.5, '1 cup:8|3 cups:24'],
  ['Pancake, plain', 227, 6.4, 28.3, 9.7, 1, '1 medium (4"):38|1 large (6"):77'],
  // Meat, fish, eggs, plant protein
  ['Chicken breast, cooked, skinless', 165, 31, 0, 3.6, 0, '1 small breast:120|1 large breast:172|1 oz:28'],
  ['Chicken thigh, cooked, skinless', 209, 26, 0, 10.9, 0, '1 thigh:52'],
  ['Ground beef, 85% lean, cooked', 250, 25.9, 0, 15.4, 0, '1 patty:85|1 oz:28'],
  ['Beef steak (sirloin), cooked', 244, 27, 0, 14, 0, '1 steak:170|1 oz:28'],
  ['Pork chop, lean, cooked', 196, 29, 0, 8, 0, '1 chop:145'],
  ['Bacon, cooked', 541, 37, 1.4, 42, 0, '1 slice:8'],
  ['Ham, deli sliced', 110, 17, 2, 3.5, 0, '1 slice:28'],
  ['Turkey breast, deli sliced', 104, 17, 4, 1.7, 0, '1 slice:28'],
  ['Salmon, Atlantic, cooked', 206, 22.1, 0, 12.4, 0, '1 fillet:170|1 oz:28'],
  ['Cod, cooked', 105, 22.8, 0, 0.9, 0, '1 fillet:180|1 oz:28'],
  ['Tuna, canned in water, drained', 116, 25.5, 0, 0.8, 0, '1 can:120|1/2 can:60'],
  ['Shrimp, cooked', 99, 24, 0.2, 0.3, 0, '3 oz:85|1 large shrimp:6'],
  ['Egg, whole', 143, 12.6, 0.7, 9.5, 0, '1 large:50|1 medium:44|1 extra large:56'],
  ['Egg white', 52, 10.9, 0.7, 0.2, 0, '1 large:33'],
  ['Tofu, firm', 144, 17.3, 2.8, 8.7, 2.3, '1/2 cup:126|1 slice:84'],
  ['Lentils, cooked', 116, 9, 20.1, 0.4, 7.9, '1 cup:198|1/2 cup:99'],
  ['Chickpeas, cooked', 164, 8.9, 27.4, 2.6, 7.6, '1 cup:164|1/2 cup:82'],
  ['Black beans, cooked', 132, 8.9, 23.7, 0.5, 8.7, '1 cup:172|1/2 cup:86'],
  ['Hummus', 166, 7.9, 14.3, 9.6, 6, '1 tbsp:15|2 tbsp:30'],
  ['Whey protein powder', 400, 80, 10, 5, 0, '1 scoop:30'],
  // Dairy
  ['Milk, 2%', 50, 3.3, 4.8, 2, 0, '1 cup:244|1/2 cup:122|1 tbsp:15'],
  ['Milk, skim', 34, 3.4, 5, 0.1, 0, '1 cup:245'],
  ['Milk, whole', 61, 3.2, 4.8, 3.3, 0, '1 cup:244'],
  ['Greek yogurt, plain, nonfat', 59, 10.2, 3.6, 0.4, 0, '3/4 cup:170|1 cup:227'],
  ['Greek yogurt, plain, 2%', 73, 9.9, 3.9, 1.9, 0, '3/4 cup:170|1 cup:227'],
  ['Yogurt, plain, whole milk', 61, 3.5, 4.7, 3.3, 0, '1 cup:245|3/4 cup:175'],
  ['Cheddar cheese', 403, 24.9, 1.3, 33.1, 0, '1 slice:28|1 oz:28|1 cup, shredded:113'],
  ['Mozzarella, part-skim', 254, 24.3, 2.8, 15.9, 0, '1 oz:28|1 cup, shredded:112'],
  ['Cottage cheese, 2%', 84, 11, 4.3, 2.3, 0, '1/2 cup:113|1 cup:226'],
  ['Parmesan, grated', 420, 38, 4, 28, 0, '1 tbsp:5'],
  ['Cream cheese', 342, 6, 4, 34, 0, '1 tbsp:14.5'],
  ['Butter', 717, 0.9, 0.1, 81.1, 0, '1 tbsp:14|1 tsp:5|1 pat:5'],
  ['Cream, half-and-half', 131, 3, 4.3, 11.5, 0, '1 tbsp:15|1 creamer cup:15'],
  ['Ice cream, vanilla', 207, 3.5, 23.6, 11, 0.7, '1/2 cup:66|1 cup:132'],
  // Fats, nuts, seeds
  ['Olive oil', 884, 0, 0, 100, 0, '1 tbsp:13.5|1 tsp:4.5'],
  ['Vegetable / canola oil', 884, 0, 0, 100, 0, '1 tbsp:14|1 tsp:4.5'],
  ['Peanut butter', 588, 25, 20, 50, 6, '1 tbsp:16|2 tbsp:32'],
  ['Almonds', 579, 21.2, 21.6, 49.9, 12.5, '1 oz (23 nuts):28|1/4 cup:36|1 almond:1.2'],
  ['Walnuts', 654, 15.2, 13.7, 65.2, 6.7, '1/4 cup:30|1 oz:28'],
  ['Cashews', 553, 18.2, 30.2, 43.9, 3.3, '1 oz:28|1/4 cup:32'],
  ['Peanuts', 567, 25.8, 16.1, 49.2, 8.5, '1 oz:28|1/4 cup:37'],
  ['Chia seeds', 486, 16.5, 42.1, 30.7, 34.4, '1 tbsp:12'],
  ['Mayonnaise', 680, 1, 0.6, 75, 0, '1 tbsp:14|1 tsp:5'],
  ['Dark chocolate, 70-85%', 598, 7.8, 45.9, 42.6, 10.9, '1 square:10|1 bar:100'],
  // Drinks
  ['Coffee, black', 1, 0.1, 0, 0, 0, '1 cup:237|1 mug:350'],
  ['Tea, unsweetened', 1, 0, 0.3, 0, 0, '1 cup:237'],
  ['Latte, 2% milk', 40, 2.7, 4, 1.6, 0, '1 small (12 oz):355|1 medium (16 oz):473'],
  ['Orange juice', 45, 0.7, 10.4, 0.2, 0.2, '1 cup:248|1 glass (200 ml):200'],
  ['Cola, regular', 38, 0, 10.6, 0, 0, '1 can (355 ml):368'],
  ['Beer, regular', 43, 0.5, 3.6, 0, 0, '1 bottle (355 ml):356|1 pint:473'],
  ['Beer, light', 29, 0.2, 1.6, 0, 0, '1 bottle (355 ml):354'],
  ['Wine, red', 85, 0.1, 2.6, 0, 0, '1 glass (5 oz):147'],
  ['Wine, white', 82, 0.1, 2.6, 0, 0, '1 glass (5 oz):147'],
  ['Spirits, 40% (vodka, gin, whisky)', 231, 0, 0, 0, 0, '1 shot (1.5 oz):42'],
  // Condiments and sweets
  ['Ketchup', 101, 1, 27.4, 0.1, 0.3, '1 tbsp:17'],
  ['Mustard, yellow', 60, 3.7, 5.8, 3.3, 4, '1 tsp:5'],
  ['Honey', 304, 0.3, 82.4, 0, 0.2, '1 tbsp:21|1 tsp:7'],
  ['Maple syrup', 260, 0, 67, 0.1, 0, '1 tbsp:20'],
  ['Sugar', 387, 0, 100, 0, 0, '1 tsp:4.2|1 tbsp:12.5'],
  ['Jam', 278, 0.4, 68.9, 0.1, 1.1, '1 tbsp:20'],
  ['Salsa', 36, 1.5, 6.6, 0.2, 1.9, '2 tbsp:32'],
  ['Soy sauce', 53, 8.1, 4.9, 0.6, 0.8, '1 tbsp:16'],
  ['Ranch dressing', 430, 1, 6, 44, 0, '1 tbsp:15|2 tbsp:30'],
  ['Oil and vinegar dressing', 449, 0, 2.5, 50, 0, '1 tbsp:16'],
  ['Potato chips', 536, 7, 53, 34.6, 4.4, '1 oz:28|1 small bag:40'],
  ['Cookie, chocolate chip', 488, 5, 64, 24, 2.4, '1 medium:16|1 large:40'],
  ['Muffin, blueberry', 377, 4.4, 54, 16, 1.4, '1 medium:113'],
  // Common meals
  ['Pizza, cheese', 266, 11.4, 33, 10, 2.3, '1 slice (14" pie):107'],
  ['French fries', 312, 3.4, 41, 15, 3.8, '1 medium serving:117|1 small serving:71'],
  ['Hamburger, single patty with bun', 254, 13, 26, 11, 1.3, '1 burger:110'],
  ['Chicken noodle soup', 25, 1.6, 3, 0.8, 0.2, '1 cup:245'],
  ['Caesar salad (with dressing)', 158, 4.8, 6.9, 12.8, 1.6, '1 cup:100|1 side salad:150'],
];
const COMMON_FOODS = COMMON_FOODS_RAW.map(([name, kcal, p, c, f, fib, portions], i) => ({
  id: 'gen:' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, brand: '', source: 'Common foods',
  per100: { kcal, p, c, f, fib },
  servings: portions.split('|').map(x => { const k = x.lastIndexOf(':'); return { label: x.slice(0, k), g: +x.slice(k + 1) }; }),
}));
function commonSearch(q) {
  const words = q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 1).map(w => w.replace(/(es|s)$/, ''));
  if (!words.length) return [];
  return COMMON_FOODS.filter(f => { const n = f.name.toLowerCase(); return words.every(w => n.includes(w)); })
    .sort((a, b) => a.name.length - b.name.length).slice(0, 10);
}

// ----- Canadian Nutrient File 2015 (Health Canada), bundled in data/cnf.json: ~5,700 generic foods with Canadian portions.
// Loaded on first use and cached offline by the service worker.
let CNF = null, cnfLoading = null;
function loadCNF() {
  if (CNF || cnfLoading) return cnfLoading || Promise.resolve(CNF);
  cnfLoading = fetch('data/cnf.json').then(r => r.json()).then(d => {
    CNF = d.foods.map(([name, kcal, p, c, f, fib, portions], i) => ({ id: 'cnf:' + i + ':' + name.slice(0, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name, brand: '', source: 'Canadian Nutrient File', per100: { kcal, p, c, f, fib }, servings: portions.map(([label, g]) => ({ label, g })), _n: name.toLowerCase() }));
    return CNF;
  }).catch(() => { cnfLoading = null; return null; });
  return cnfLoading;
}
function cnfSearch(q) {
  if (!CNF) return null; // not loaded yet
  const words = q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 1).map(w => w.replace(/(es|s)$/, ''));
  if (!words.length) return [];
  const score = f => (f._n.startsWith(words[0]) ? 0 : 50) + (/\braw\b/.test(f._n) ? -5 : 0) + f._n.length / 4;
  return CNF.filter(f => words.every(w => f._n.includes(w))).sort((a, b) => score(a) - score(b)).slice(0, 12);
}
