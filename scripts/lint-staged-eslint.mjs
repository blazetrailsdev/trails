import { ESLint } from "eslint";

const HELD_AT_WARN = new Set(["@typescript-eslint/no-unnecessary-type-assertion"]);

const WARN = 1;

const eslint = new ESLint({
  fix: (message) => !(message.severity === WARN && HELD_AT_WARN.has(message.ruleId ?? "")),
});
const results = await eslint.lintFiles(process.argv.slice(2));
await ESLint.outputFixes(results);

const formatter = await eslint.loadFormatter("stylish");
const report = await formatter.format(results);
if (report) console.log(report);

process.exitCode = results.some((result) => result.errorCount > 0) ? 1 : 0;
