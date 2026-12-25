import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

const [pkg, trails, standalone] = process.argv.slice(2);

const NOT_NUMBERS = new Set([
  "rails-api.json",
  "ts-api.json",
  "rails-tests.json",
  "ts-tests.json",
  "ar-closure.json",
]);

const ARITY_POOL = {
  story: "arity-pool-compares-a-getter-with-a-dependency-homonym",
  values: "trails 33, standalone 30",
};

const KNOWN = {
  "api-compare/api-comparison.json.results.0.arity.compared": ARITY_POOL,
  "api-compare/arity-mismatches.json.compared": ARITY_POOL,
};

const read = async (file) =>
  JSON.parse((await readFile(file, "utf8")).replaceAll(`packages/${pkg}/`, ""), (key, value) =>
    key === "generatedAt" ? undefined : value,
  );

function differences(a, b, at = "") {
  if (isDeepStrictEqual(a, b)) return [];
  const branches = [a, b].every((v) => typeof v === "object" && v !== null);
  if (!branches) return [[at, `trails ${JSON.stringify(a)}, standalone ${JSON.stringify(b)}`]];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap((key) => differences(a[key], b[key], `${at}.${key}`));
}

const failures = [];
const known = new Set(Object.keys(KNOWN));
const artifacts = {};
for (const tool of ["api-compare", "test-compare"]) {
  const names = async (dir) =>
    (await readdir(path.join(dir, tool))).filter((f) => f.endsWith(".json") && !NOT_NUMBERS.has(f));
  for (const name of new Set([...(await names(trails)), ...(await names(standalone))])) {
    const [a, b] = await Promise.all(
      [trails, standalone].map((dir) => read(path.join(dir, tool, name)).catch(() => "missing")),
    );
    artifacts[name] = a;
    for (const [at, values] of differences(a, b, `${tool}/${name}`)) {
      const isKnown = known.delete(at) && KNOWN[at].values === values;
      if (isKnown) console.log(`known (${KNOWN[at].story}): ${at}: ${values}`);
      else failures.push(`${at}: ${values}`);
    }
  }
}
for (const at of known) failures.push(`${at}: equal now; remove it from KNOWN in numbers.mjs`);
for (const report of ["arms-report", "privates"]) {
  const [a, b] = await Promise.all(
    [trails, standalone].map((dir) => readFile(path.join(dir, `${report}.txt`), "utf8")),
  );
  if (a !== b) failures.push(`${report}:\n--- trails\n${a}\n--- standalone\n${b}`);
}

const api = artifacts["api-comparison.json"].results.find((r) => r.package === pkg);
const tests = artifacts["convention-comparison.json"].results.find((r) => r.package === pkg);
const calls = artifacts["call-mismatches.json"];
if (!(api?.matched > 0 && tests?.totalMatched > 0 && calls.compared > 0))
  failures.push(`${pkg}: the comparison measured nothing`);
console.log(
  `${pkg}: ${api?.matched}/${api?.totalMethods} methods, ${calls.compared} call bodies, ` +
    `${artifacts["call-skeletons.json"].skeletons.length} arm pairs, ` +
    `${tests?.totalMatched}/${tests?.totalRubyTests} tests, ` +
    `${tests?.totalAssertionMismatch} assertion mismatches; ` +
    `${Object.keys(artifacts).length} artifacts compared`,
);
if (failures.length > 0) {
  console.error(`::error::parity measured ${pkg} differently outside trails`);
  console.error(failures.join("\n"));
  process.exit(1);
}
