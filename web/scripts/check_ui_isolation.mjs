import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");
const srcDir = path.join(webRoot, "src");

const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".css"]);

const SERVER_ONLY_WEIGHTS = [
  "glm_models.json",
  "lgbm_freq.json",
  "lgbm_sev.json",
  "lgbm_meta.json",
  "recommender_matrix.json",
  "recommender_rules.json",
];

const FORBIDDEN_IN_RECOMMENDER = [
  { label: "EUR currency code", pattern: /\bEUR\b/i },
  { label: "euro symbol", pattern: /€/ },
  { label: "premium term", pattern: /\bpremiums?\b/i },
  { label: "BonusMalus term", pattern: /BonusMalus/i },
  { label: "freMTPL2 term", pattern: /freMTPL2/i },
  { label: "loss_ratio term", pattern: /loss_ratio/i },
  { label: "/api/quote endpoint", pattern: /\/api\/quote/i },
  { label: "fetchQuote helper", pattern: /\bfetchQuote\b/ },
  { label: "formatEur helper", pattern: /\bformatEur\b/ },
];

const FORBIDDEN_IN_PRICING = [
  { label: "/api/recommend endpoint", pattern: /\/api\/recommend/i },
  { label: "fetchRecommend helper", pattern: /\bfetchRecommend\b/ },
  { label: "CoIL 2000 reference", pattern: /coil\s*2000/i },
  { label: "APERSAUT product code", pattern: /\bAPERSAUT\b/ },
  { label: "CARAVAN product code", pattern: /\bCARAVAN\b/ },
  { label: "AWAPART product code", pattern: /\bAWAPART\b/ },
];

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (CODE_EXTS.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

function extractSpecifiers(source) {
  const specs = [];
  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /require\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(source)) !== null) {
      specs.push(m[1]);
    }
  }
  return specs;
}

function rel(filePath) {
  return path.relative(webRoot, filePath).replaceAll("\\", "/");
}

const errors = [];
const allSrcFiles = walkFiles(srcDir);

// >>> Gate 1: Server-only model weights must never be referenced in src/
for (const file of allSrcFiles) {
  const content = fs.readFileSync(file, "utf8");
  for (const weight of SERVER_ONLY_WEIGHTS) {
    if (content.includes(weight)) {
      errors.push(`[server-only-weights] ${rel(file)} references ${weight}`);
    }
  }
}

// >>> Gate 2: formatEur must live strictly inside src/features/pricing/
for (const file of walkFiles(path.join(srcDir, "lib"))) {
  const content = fs.readFileSync(file, "utf8");
  if (/\bformatEur\b/.test(content)) {
    errors.push(`[currency-scope] ${rel(file)} must not define or export formatEur`);
  }
}

// >>> Gate 3: Pricing isolation
const pricingDir = path.join(srcDir, "features", "pricing");
const pricingFiles = walkFiles(pricingDir);
for (const file of pricingFiles) {
  const raw = fs.readFileSync(file, "utf8");
  const clean = stripComments(raw);
  for (const spec of extractSpecifiers(clean)) {
    if (spec.includes("recommender")) {
      errors.push(`[module-isolation] ${rel(file)} imports recommender path "${spec}"`);
    }
  }
  for (const rule of FORBIDDEN_IN_PRICING) {
    if (rule.pattern.test(clean)) {
      errors.push(`[pricing-purity] ${rel(file)} contains ${rule.label}`);
    }
  }
}

// >>> Gate 4: Recommender isolation and lexical purity
const recommenderDir = path.join(srcDir, "features", "recommender");
const recommenderFiles = walkFiles(recommenderDir);
for (const file of recommenderFiles) {
  const raw = fs.readFileSync(file, "utf8");
  const clean = stripComments(raw);
  for (const spec of extractSpecifiers(clean)) {
    if (spec.includes("pricing")) {
      errors.push(`[module-isolation] ${rel(file)} imports pricing path "${spec}"`);
    }
  }
  for (const rule of FORBIDDEN_IN_RECOMMENDER) {
    if (rule.pattern.test(clean)) {
      errors.push(`[recommender-purity] ${rel(file)} contains ${rule.label}`);
    }
  }
}

// >>> Gate 5: Honesty labels (verified once feature modules exist)
if (pricingFiles.length > 0) {
  const pricingText = pricingFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  if (!/simulated/i.test(pricingText)) {
    errors.push("[honesty-label] src/features/pricing/ must visibly label demand as simulated");
  }
  if (!pricingText.includes("Simulated Choice Probability")) {
    errors.push(
      '[honesty-label] src/features/pricing/ must include "Simulated Choice Probability"',
    );
  }
}
if (recommenderFiles.length > 0) {
  const recText = recommenderFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  if (!recText.includes("rules, not ML")) {
    errors.push('[honesty-label] src/features/recommender/ must include "rules, not ML"');
  }
  if (!recText.includes("EASE")) {
    errors.push('[honesty-label] src/features/recommender/ must label EASE model outputs');
  }
}

if (errors.length > 0) {
  console.error("UI isolation check FAILED:");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `UI isolation check PASSED (${allSrcFiles.length} src files, ${pricingFiles.length} pricing, ${recommenderFiles.length} recommender).`,
);
