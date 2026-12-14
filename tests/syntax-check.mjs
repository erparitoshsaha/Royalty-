import fs from "node:fs";
import path from "node:path";
import { transform } from "esbuild";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const SERVER_DIR = path.join(ROOT, "server");
const API_DIR = path.join(ROOT, "api");
const TESTS_DIR = path.join(ROOT, "tests");

function collectFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "data") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full, exts));
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

const forbiddenPatterns = [
  { name: "DEMO_RAW_ROWS", re: /\bDEMO_RAW_ROWS\b/ },
  { name: "createDemoRecords", re: /\bcreateDemoRecords\b/ },
  { name: "DEMO_DATASET_INFO", re: /\bDEMO_DATASET_INFO\b/ },
  { name: "loadReferenceDataset", re: /\bloadReferenceDataset\b/ },
  { name: "mockData", re: /\bmockData\b/i },
  { name: "sampleTransactions", re: /\bsampleTransactions\b/ },
  { name: "dummyData", re: /\bdummyData\b/i },
];

if (!fs.existsSync(path.join(ROOT, "public", "Metadata-Format.csv"))) {
  throw new Error("Active working dataset public/Metadata-Format.csv must be present (8,460 demo records).");
}

const files = [
  ...collectFiles(SRC_DIR, [".js", ".jsx"]),
  ...collectFiles(SERVER_DIR, [".js"]),
  ...collectFiles(API_DIR, [".js"]),
  ...collectFiles(TESTS_DIR, [".mjs", ".js"]),
];

let checked = 0;
for (const file of files) {
  const code = fs.readFileSync(file, "utf8");
  const loader = file.endsWith(".jsx") ? "jsx" : "js";
  await transform(code, { loader, sourcefile: file });

  if (file.startsWith(SRC_DIR)) {
    for (const pat of forbiddenPatterns) {
      if (pat.re.test(code)) {
        throw new Error(`Forbidden demo/mock identifier (${pat.name}) found in ${file}`);
      }
    }
  }
  checked++;
}

console.log(`Syntax & static audit check passed across ${checked} source and test files.`);
