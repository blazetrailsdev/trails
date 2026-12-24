import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PACKAGE = resolve(import.meta.dirname, "../..");
const TSC = resolve(PACKAGE, "../../node_modules/.bin/tsc");

export function temporaryDirectory(): string {
  mkdirSync(join(PACKAGE, "tmp"), { recursive: true });
  return mkdtempSync(join(PACKAGE, "tmp/samples-"));
}

export function typeCheck(files: Record<string, string>): string {
  const directory = temporaryDirectory();
  try {
    for (const [name, code] of Object.entries(files)) {
      writeFileSync(join(directory, `${name}.ts`), `${code}\nexport {};\n`);
    }
    const options = {
      extends: resolve(PACKAGE, "../../tsconfig.json"),
      compilerOptions: {
        noEmit: true,
        composite: false,
        incremental: false,
        types: ["node"],
        typeRoots: [resolve(PACKAGE, "node_modules/@types")],
      },
      include: ["*.ts"],
    };
    writeFileSync(join(directory, "tsconfig.json"), JSON.stringify(options));
    const { stdout, stderr } = spawnSync(TSC, ["-p", directory, "--pretty", "false"], {
      cwd: directory,
      encoding: "utf8",
    });
    return `${stdout}${stderr}`;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
