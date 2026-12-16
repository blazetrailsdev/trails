import { ESLint } from "eslint";

const HELD_AT_WARN = new Set(["@typescript-eslint/no-unnecessary-type-assertion"]);

const WARN = 1;

const start = performance.now();
// A content-keyed cache: a file lint-staged lints again unchanged (a retried or
// amended commit) costs no type-aware lint. Its key covers the config too.
const eslint = new ESLint({
  cache: true,
  cacheLocation: "node_modules/.cache/eslint-staged/",
  cacheStrategy: "content",
  fix: (message) => !(message.severity === WARN && HELD_AT_WARN.has(message.ruleId ?? "")),
});
const results = await eslint.lintFiles(process.argv.slice(2));
await ESLint.outputFixes(results);

const formatter = await eslint.loadFormatter("stylish");
const report = await formatter.format(results);
if (report) console.log(report);

if (process.env.TRAILS_HOOK_TIMING)
  console.error(
    `hook-timing: eslint ${results.length} files: ${Math.round(performance.now() - start)}ms`,
  );

process.exitCode = results.some((result) => result.errorCount > 0) ? 1 : 0;
