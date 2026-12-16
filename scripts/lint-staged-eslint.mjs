import { ESLint } from "eslint";

const HELD_AT_WARN = new Set(["@typescript-eslint/no-unnecessary-type-assertion"]);

const WARN = 1;

const files = process.argv.slice(2);
const started = performance.now();

/**
 * Type-aware rules build a TypeScript program per tsconfig a staged file sits
 * in, which was most of a commit's wall time (RFC 0384,
 * commit-hook-cost-is-measured-and-cut). The commit lints without them; the
 * per-PR Lint job runs them on every changed file.
 */
async function typedRules() {
  const probe = new ESLint();
  const typed = new Set();
  for (const file of files) {
    const config = await probe.calculateConfigForFile(file);
    if (!config) continue;
    for (const id of Object.keys(config.rules ?? {})) {
      const at = id.lastIndexOf("/");
      if (at < 0) continue;
      const rule = config.plugins?.[id.slice(0, at)]?.rules?.[id.slice(at + 1)];
      if (rule?.meta?.docs?.requiresTypeChecking) typed.add(id);
    }
  }
  return typed;
}

const typed = await typedRules();

const eslint = new ESLint({
  fix: (message) => !(message.severity === WARN && HELD_AT_WARN.has(message.ruleId ?? "")),
  overrideConfig: {
    languageOptions: { parserOptions: { projectService: false, project: null } },
    rules: Object.fromEntries([...typed].map((id) => [id, "off"])),
  },
});
const results = await eslint.lintFiles(files);
await ESLint.outputFixes(results);

const formatter = await eslint.loadFormatter("stylish");
const report = await formatter.format(results);
if (report) console.log(report);

if (process.env.HOOK_TIMING)
  console.error(`hook-timing: eslint ${Math.round(performance.now() - started)}ms`);

process.exitCode = results.some((result) => result.errorCount > 0) ? 1 : 0;
