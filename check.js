// Revisa el catálogo y todas las rutas del test sin abrir el navegador:  node check.js
const fs = require("fs");
const assert = require("assert");

const js = fs.readFileSync(__dirname + "/index.html", "utf8").split("<script>")[1];
const part = (from, to) => {
  const a = js.indexOf(from), b = js.indexOf(to, a);
  assert(a >= 0 && b > a, `No encuentro en index.html el bloque que empieza por: ${from}`);
  return js.slice(a, b);
};
const { products, SOLD_OUT, isSoldOut, isOnOrder, LEARN_ARTICLES, findProduct, QUIZ_GOALS, QUIZ_BRANCHES, QUIZ_TEXT, ONLY_FOR, quizFlow, quizBranch, getQuizResults, answer, searchMatcher } = new Function(
  part("// ---------- AGOTADOS ----------", "// --- Integración de pagos") +
  part("function findProduct", "function cartTotal") +
  part("// Ignora tildes", "function waLink") +
  part("// ---------- TEST ----------", "const quizOverlay") +
  part("const LEARN_ARTICLES", "const learnOverlay") +
  "return { products, SOLD_OUT, isSoldOut, isOnOrder, LEARN_ARTICLES, findProduct, QUIZ_GOALS, QUIZ_BRANCHES, QUIZ_TEXT, ONLY_FOR, quizFlow, quizBranch, getQuizResults, searchMatcher, answer: a => { quizAnswers = a; } };"
)();

// --- Catálogo ---
const skus = products.map(p => p.sku);
assert.strictEqual(new Set(skus).size, skus.length, "Hay SKU repetidos");
for (const sku of SOLD_OUT) assert(findProduct(sku), `Agotado con SKU que no existe: ${sku}`);
for (const p of products.filter(p => p.items)) {
  // los preservativos no se venden sueltos en el catálogo: cuestan 10.000 dentro del combo
  const sum = p.items.reduce((t, it) => {
    assert(it.sku ? findProduct(it.sku) : it.name.startsWith("Preservativos"), `${p.name}: componente sin SKU válido (${it.name})`);
    return t + (it.sku ? findProduct(it.sku).price : 10000);
  }, 0);
  assert.strictEqual(p.oldPrice, sum, `${p.name}: el precio tachado no es la suma de sus productos`);
  assert(p.price < sum, `${p.name}: el combo no ahorra nada`);
}

for (const p of products) assert(p.price > 0 && Number.isInteger(p.price), `${p.name}: precio inválido`);

// --- Descuentos: ninguno pasa del 20 % (un cero de menos se nota aquí) ---
const onSale = products.filter(p => p.oldPrice && !p.items);
for (const p of onSale) assert(p.price < p.oldPrice && p.price >= p.oldPrice * 0.8, `${p.name}: revisa el descuento, ${p.oldPrice} → ${p.price}`);

// --- Por encargo ---
const onOrder = products.filter(isOnOrder);
assert(onOrder.length, "No hay productos por encargo");
for (const p of onOrder) assert(p.sub && p.description && p.link, `${p.name}: le falta grupo, descripción o foto`);

// --- Guías de Aprende: el botón final lleva a algo que existe ---
for (const { title, points, go } of LEARN_ARTICLES) {
  assert(points.every(pt => pt.length === 2 && pt[0] && pt[1]), `Guía "${title}": punto incompleto`);
  if (go && go.cat) assert(products.some(p => p.cat === go.cat && (!go.sub || p.sub === go.sub)), `Guía "${title}": no existe ${go.cat} / ${go.sub}`);
}

// --- Buscador ---
const search = q => products.filter(searchMatcher(q));
for (const q of ["lenceria", "LENCERÍA", "vibradores", "lubricante anal", "preservativos", "aceite caliente", "copa menstrual", "lactancia", "suelo pelvico"]) assert(search(q).length, `Buscar "${q}" no encuentra nada`);
assert(search("talla s").every(p => p.cat !== "Lencería" || /\bS\b/.test(p.size)), "Buscar \"talla s\" trae lencería de otras tallas");
assert.strictEqual(search("").length, products.length);

// --- Test: cada SKU que menciona existe ---
for (const [id, g] of Object.entries(QUIZ_GOALS))
  for (const sku of [...(g.picks || []), ...(g.combos || []), ...(g.extra ? [g.extra] : [])]) assert(findProduct(sku), `Test (${id}): no existe ${sku}`);
for (const sku of Object.values(ONLY_FOR).flat()) assert(findProduct(sku), `ONLY_FOR: no existe ${sku}`);

// --- Test: todas las combinaciones de respuestas ---
let paths = 0;
(function walk(answers, step) {
  answer(answers);
  const flow = quizFlow();
  if (step < flow.length) {
    const values = flow[step] === "goal" ? QUIZ_BRANCHES[quizBranch()] : QUIZ_TEXT[flow[step]].options.map(o => o.value);
    values.forEach(value => walk({ ...answers, [flow[step]]: value }, step + 1));
    return;
  }
  paths++;
  const route = Object.values(answers).join(" > ");
  const cards = getQuizResults().map(c => c.p);
  if (process.argv.includes("--ver")) console.log(`${route}\n    ${cards.map(p => `${p.name}${p.size ? ` (${p.size})` : ""} $${p.price}`).join("\n    ")}`);

  assert(flow.length <= 5, `${route}: demasiadas preguntas`);
  assert(cards.length <= 5, `${route}: ${cards.length} recomendaciones`);
  if (cards.length < 3) console.warn(`Pocas opciones disponibles (${cards.length}): ${route}`);
  assert.strictEqual(new Set(cards).size, cards.length, `${route}: producto repetido`);
  assert(!cards.some(isSoldOut), `${route}: recomienda un agotado`);
  const { who, anatomy, partner, talla } = answers;
  const parts = cards.flatMap(p => p.items ? p.items.map(it => findProduct(it.sku)).filter(Boolean) : [p]);
  const bodies = [anatomy, who === "pareja" ? partner : anatomy];
  if (who !== "regalo" && !bodies.includes("no_decir"))
    for (const body of ["vagina", "pene"]) if (!bodies.includes(body))
      assert(!parts.some(p => ONLY_FOR[body].includes(p.sku)), `${route}: recomienda algo que solo sirve para ${body}`);
  if (talla && talla !== "todas")
    for (const p of parts) if (p.cat === "Lencería") assert(new RegExp(`\\b${talla}\\b`).test(p.size), `${route}: ${p.name} no viene en talla ${talla}`);
})({}, 0);

const out = products.filter(isSoldOut).map(p => p.name);
console.log(`Todo bien: ${products.length} productos (${onOrder.length} por encargo, ${onSale.length} con descuento), ${LEARN_ARTICLES.length} guías, ${paths} rutas del test revisadas.\nAgotados (${out.length}): ${out.join(", ")}`);
