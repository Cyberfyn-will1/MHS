/**
 * Build the MHS curriculum file from the reference UNEB revision platform.
 *
 * Author : Newton Paul
 * Project: Mengo Hub School (MHS)
 * Purpose: The reference project keeps every subject topic as a compact tuple
 *          inside TypeScript files. This script reads those tuples and writes
 *          one plain JSON file that the Python backend loads at start-up.
 *
 * Run: node scripts/build_curriculum.mjs
 * Out: data/curriculum/curriculum.json
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "reference", "interactive-uneb-revision-platform", "src", "db", "curriculum");
const OUT_DIR = path.join(ROOT, "data", "curriculum");
const OUT = path.join(OUT_DIR, "curriculum.json");

const FILES = ["olevel-core.ts", "olevel-electives.ts", "alevel.ts"];

/** Read one exported array of subject objects out of a TS source file. */
function readSubjects(file) {
  const source = fs.readFileSync(path.join(SRC, file), "utf8");
  const start = source.indexOf("= [");
  if (start < 0) throw new Error(`No subject array in ${file}`);
  const literalStart = source.indexOf("[", start);
  const literalEnd = source.lastIndexOf("]");
  const literal = source.slice(literalStart, literalEnd + 1);
  // The literal is trusted local data (strings, numbers, arrays only).
  const subjects = new Function(`return (${literal});`)();

  // Drop the few fields that contain long prose we do not need twice.
  return subjects.map((s) => ({
    slug: s.slug,
    name: s.name,
    code: s.code,
    levelGroup: s.levelGroup,
    paperType: s.paperType,
    department: s.department,
    iconName: s.iconName,
    classes: s.classes,
    description: s.description,
    topics: s.topics.map((t) => ({
      classLevel: t[0],
      term: t[1],
      title: t[2],
      location: t[3],
      actor: t[4],
      situation: t[5],
      principle: t[6],
      ruleLabel: t[7],
      ruleExpr: t[8],
      keyTerms: t[9],
      solution: t[10],
      pitfall: t[11],
      metric: t[12] || null,
      verb: t[13] || "Explain",
    })),
  }));
}

const subjects = FILES.flatMap(readSubjects);
subjects.sort((a, b) => a.name.localeCompare(b.name));

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(
  OUT,
  JSON.stringify({ generatedAt: new Date().toISOString(), subjects }, null, 0),
  "utf8"
);

const topics = subjects.reduce((n, s) => n + s.topics.length, 0);
console.log(`curriculum.json written: ${subjects.length} subjects, ${topics} topics`);
