// Lectura de un snapshot de /api/products. No conecta ni escribe en una BD.
// Uso: node scripts/generate-dupes.js /ruta/catalogo.json
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { normalize, normalizeBrand, identityTokens, concentrationOf, isSet } = require("../src/models/productMatcher");
const { perfumeSegmentForBrand } = require("../src/models/perfumeSegments");

const NOISE = new Set(["de", "del", "the", "le", "la", "les", "l", "for", "pour", "by", "of", "and", "perfume", "parfum", "parfums", "perfumes", "hombre", "mujer", "masculino", "femenino", "unisex", "homme", "femme", "man", "men", "woman", "women", "her", "him", "tester", "recargable", "spray", "vapo"]);
function text(value) {
  return normalize(value).replace(/\bysl\b/g, "yves saint laurent").replace(/\bjpg\b/g, "jean paul gaultier");
}
function modelTokens(name, brand) {
  return [...identityTokens({ name: text(name), brand, unit: "" })].filter(token => !NOISE.has(token));
}
function references(product) {
  const input = [product.name, product.description].filter(Boolean).join(". ");
  const matches = [...input.matchAll(/\b(?:inspirad[oa]s?\s+en|inspiraci[oó]n\s+(?:en|de))\s+([^.!?\n:]+?)(?=\s+Notas\b|[.!?\n:]|$)/gi)];
  return [...new Set(matches.map(match => match[1].replace(/<[^>]+>/g, "").replace(/[()“”]/g, "").trim()).filter(Boolean))];
}
function candidates(products) {
  const rows = [];
  const originals = products.filter(p => !isSet(p)).map(original => ({ original,
    brand: normalizeBrand(original.brand), brandTokens: text(original.brand).split(" ").filter(token => !NOISE.has(token)),
    actual: modelTokens(original.name, original.brand), concentration: concentrationOf(original),
  }));
  for (const dupe of products.filter(p => perfumeSegmentForBrand(p.brand) === "arabic" && !isSet(p))) {
    for (const reference of references(dupe)) {
      const ref = text(reference);
      const matches = [];
      for (const { original, brand, brandTokens, actual, concentration } of originals) {
        if (original.id === dupe.id || brand === normalizeBrand(dupe.brand)) continue;
        if (!brandTokens.length || !brandTokens.every(token => ref.split(" ").includes(token))) continue;
        const wanted = modelTokens(ref, original.brand);
        if (!wanted.length || !actual.length) continue;
        const coverage = wanted.filter(token => actual.includes(token)).length / wanted.length;
        const precision = actual.filter(token => wanted.includes(token)).length / actual.length;
        const declaredConcentration = concentrationOf({ name: ref });
        const concentrationMatches = !declaredConcentration || declaredConcentration === concentration;
        const refMale = /\b(?:homme|man|men|hombre|male|uomo)\b/.test(ref);
        const refFemale = /\b(?:femme|woman|women|mujer|her|donna)\b/.test(ref);
        const originalText = text(`${original.name} ${original.gender}`);
        const oppositeGender = dupe.gender && original.gender && ![dupe.gender, original.gender].includes("Unisex") && dupe.gender !== original.gender;
        const genderMatches = !oppositeGender && !(refMale && /\b(?:mujer|femenino|woman|femme|donna)\b/.test(originalText)) && !(refFemale && /\b(?:hombre|masculino|man|homme|uomo)\b/.test(originalText));
        if (coverage >= .7 && precision >= .7) matches.push({ original, score: Math.min(coverage, precision), exact: coverage === 1 && precision === 1 && concentrationMatches && genderMatches });
      }
      matches.sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score || (b.original.matchedStores || 0) - (a.original.matchedStores || 0) || a.original.id.localeCompare(b.original.id));
      const best = matches[0];
      // Sólo identidad completa y marca explícita. Otros matches quedan en revisión.
      rows.push({ dupe, reference, original: best?.original || null, confidence: best?.exact && best.original.source ? "alta" : best ? "revisar" : "sin coincidencia", matches: matches.length });
    }
  }
  // Un dupe con dos referencias distintas requiere revisión humana.
  for (const row of rows) if (rows.filter(other => other.dupe.id === row.dupe.id).length > 1) row.confidence = "revisar";
  return rows;
}

function generate(products, date = new Date().toISOString()) {
  const rows = candidates(products);
  const seed = rows.filter(row => row.confidence === "alta").map(({ dupe, original, reference }) => ({
    id: createHash("sha256").update(`${dupe.id}:${original.id}`).digest("hex").slice(0, 24),
    originalProductId: original.id, dupeProductId: dupe.id, source: "tienda", verified: false, active: true,
    evidence: `Inspirado en ${reference}`, sourceUrl: dupe.sourceUrl || null, createdAt: date, updatedAt: date,
  }));
  const escape = value => String(value).replace(/\|/g, "\\|").replace(/\n/g, " ");
  const report = `# Candidatos de dupes\n\nFecha: ${date}. Fuente: snapshot de la API pública de FullFragance, descripciones existentes de tiendas. No se consultó Fragrantica.\n\n${products.length} productos; ${rows.length} referencias árabes; ${seed.length} pares sembrados (fuente tienda, sin verificar).\n\nConfianza técnica del emparejamiento, no similitud olfativa. Alta exige marca explícita y todos los tokens de modelo, sin modificadores extra; respeta concentración y género declarados. Se elige entre tamaños equivalentes la ficha con más tiendas. Los casos parciales, ambiguos o sin ficha quedan fuera de la semilla para revisión del dueño. Las afirmaciones de las tiendas pueden ser incorrectas aunque el emparejamiento sea exacto.\n\n| Dupe (ID) | Referencia literal breve | Original propuesto (ID) | Confianza |\n|---|---|---|---|\n` + rows.map(row => `| ${escape(`${row.dupe.brand} ${row.dupe.name} (${row.dupe.id})`)} | ${escape(row.reference)} | ${escape(row.original ? `${row.original.brand} ${row.original.name} (${row.original.id})` : "Sin ficha identificada")} | ${row.confidence} |`).join("\n") + "\n";
  return { seed, report, rows };
}

if (require.main === module) {
  if (!process.argv[2]) throw new Error("Indica un snapshot JSON local del catálogo.");
  const data = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const { seed, report, rows } = generate(Array.isArray(data) ? data : data.products);
  fs.writeFileSync(path.join(__dirname, "../src/data/dupes/seed.json"), JSON.stringify(seed, null, 2) + "\n");
  fs.writeFileSync(path.join(__dirname, "../../docs/dupes-candidatos.md"), report);
  console.log(JSON.stringify({ candidates: rows.length, seeded: seed.length }));
}
module.exports = { candidates, generate, references };
