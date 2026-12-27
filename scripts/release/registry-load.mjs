import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

function loader(dir, manifest) {
  const shipsSource = !existsSync(path.join(dir, "dist")) && manifest.dependencies?.tsx;
  if (!shipsSource) return [];
  const tsx = createRequire(path.join(realpathSync(dir), "package.json")).resolve("tsx");
  return ["--import", pathToFileURL(tsx).href];
}

/**
 * Imports each package installed under `scope` in a process of its own, so one
 * cannot supply what another forgot to import, and answers the failures. A
 * package with no `dist` that depends on `tsx` ships TypeScript source and
 * loads through it, as its bin does.
 */
export function loadFailures(scope) {
  const failures = [];
  for (const name of readdirSync(scope)) {
    const dir = path.join(scope, name);
    const manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
    if (!(manifest.exports?.["."] ?? manifest.main)) continue;
    const script = `import(${JSON.stringify(manifest.name)}).then(() => process.exit(0))`;
    try {
      execFileSync(process.execPath, [...loader(dir, manifest), "-e", script], {
        cwd: path.resolve(scope, "../.."),
        stdio: "pipe",
        timeout: 60_000,
      });
    } catch (error) {
      const output = String(error.stderr).trim() || error.message;
      const missing = /Cannot find package '([^']+)'/.exec(output)?.[1];
      if (missing && manifest.peerDependenciesMeta?.[missing]?.optional) continue;
      failures.push(`${manifest.name} does not load: ${output}`);
    }
  }
  return failures;
}
