import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import { expect } from "vitest";
import { TRAILS_FRAMEWORK_ROOT } from "./isolation/paths.js";

export interface GeneratedApp {
  root: string;
  run(...command: string[]): Promise<[output: string, passed: boolean]>;
  remove(): void;
}

export async function generatedApp(prefix: string): Promise<GeneratedApp> {
  const base = Dir.mktmpdir(prefix, File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
  const root = File.join(base, "blog");
  const trails = File.join(TRAILS_FRAMEWORK_ROOT, "packages/trailties/bin/trails.js");
  const [output, , created] = await Open3.capture3(
    "node",
    trails,
    "new",
    "blog",
    "--skip-install",
    "--skip-git",
    { chdir: base },
  );
  expect(created.isSuccess(), String(output)).toBe(true);

  const modules = File.join(root, "node_modules");
  const installed = File.join(TRAILS_FRAMEWORK_ROOT, "node_modules");
  for (const dir of ["@blazetrails", "@eslint", ".bin"]) {
    FileUtils.mkdirP(File.join(modules, dir));
  }
  for (const dir of await Dir.globAsync(File.join(TRAILS_FRAMEWORK_ROOT, "packages/*"))) {
    FileUtils.lnS(dir, File.join(modules, "@blazetrails", File.basename(dir)));
  }
  for (const [name, target] of [
    ...["eslint", "prettier", "eslint-config-prettier", "typescript-eslint"].map((n) => [n, n]),
    ...[
      "vite",
      "vitest",
      "@types",
      "@eslint/js",
      ".bin/eslint",
      ".bin/prettier",
      ".bin/vitest",
    ].map((n) => [n, n]),
    ["typescript", "typescript-6"],
    [".bin/trails", "../packages/trailties/bin/trails.js"],
  ]) {
    FileUtils.lnS(File.join(installed, target), File.join(modules, name));
  }
  return {
    root,
    async run(...command) {
      const [stdout, stderr, status] = await Open3.capture3(command[0], ...command.slice(1), {
        chdir: root,
      });
      return [`${stdout}${stderr}`, status.isSuccess() === true];
    },
    remove: () => void FileUtils.rmRf(base),
  };
}
