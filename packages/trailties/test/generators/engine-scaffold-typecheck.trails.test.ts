import { describe, expect, it } from "vitest";
import ts from "typescript-5";
import { init } from "@blazetrails/activerecord-cli/ts-plugin";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { quietly } from "@blazetrails/activesupport/testing/stream";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";

async function appendTo(file: string, text: string): Promise<void> {
  await File.writeAsync(file, `${await File.readAsync(file)}${text}`);
}

function editorDiagnostics(cwd: string): string[] {
  const { config } = ts.readConfigFile(`${cwd}/tsconfig.json`, ts.sys.readFile);
  const { options, fileNames } = ts.parseJsonConfigFileContent(config, ts.sys, cwd);
  const languageServiceHost: ts.LanguageServiceHost = {
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    directoryExists: ts.sys.directoryExists,
    realpath: ts.sys.realpath,
    getScriptFileNames: () => fileNames,
    getScriptVersion: () => "1",
    getScriptSnapshot: (f) => ts.ScriptSnapshot.fromString(ts.sys.readFile(f) ?? ""),
    getCurrentDirectory: () => cwd,
    getCompilationSettings: () => options,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
  };
  const service = init({ typescript: ts }).create({
    languageService: ts.createLanguageService(languageServiceHost),
    languageServiceHost,
    project: { getCurrentDirectory: () => cwd },
    config: config.compilerOptions.plugins[0],
  });
  return fileNames
    .flatMap((f) =>
      f.includes("/app/") || f.includes("/test/") ? service.getSemanticDiagnostics(f) : [],
    )
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
    .filter((message) => !message.startsWith("Property 'bukkits_product_lines' does not exist"));
}

describe("ScaffoldGeneratorEngineTypecheckTest", { timeout: 600_000 }, () => {
  for (const args of [
    ["--mountable"],
    ["--full"],
    ["--mountable", "--api"],
    ["--full", "--api"],
    ["--mountable", "--api", "--skip-action-mailer"],
  ]) {
    it(`scaffold type-checks inside ${args.join(" ")} engine`, async () => {
      const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
      try {
        await new PluginHelpers().withNewPlugin(`${root}/bukkits`, ...args, async () => {
          await quietly(() =>
            rbFBackquote(`bin/trails g scaffold product_line title:string;
            bin/trails db:migrate`),
          );
          if (args.includes("--skip-action-mailer")) {
            await quietly(() => rbFBackquote("bin/trails g model admin/thing name:string"));
            await rbFBackquote("bin/trails db:migrate");
            await appendTo(
              "app/models/bukkits/admin/thing.ts",
              "const name: string | null = new Thing().name;\nvoid name;\n",
            );
            await appendTo(
              "test/dummy/config/environments/test.ts",
              `import { constGet } from "@blazetrails/ruby-compat/variable";
              Trails.application.config.toPrepare(() => void constGet(Object, "Bukkits::ProductLine"));\n`,
            );
          }
          expect(await rbFBackquote("TRAILS_ENV=test bin/trails build 2>&1")).toBe("");
          expect(await File.isExistAsync("test/dummy/.trails/routes-augmentation.d.ts")).toBe(true);
          for (const file of ["constants.generated.d.ts", "imports.generated.js"]) {
            expect(
              await File.readAsync(`test/dummy/.trails/autoload/trails.main/${file}`),
            ).toContain("/product-line");
          }
          const editor = args.includes("--mountable") ? editorDiagnostics(Dir.pwd()) : [];
          expect(editor).toEqual([]);
          if (args.includes("--api")) return;
          const view = `app/views/${args.includes("--mountable") ? "bukkits/" : ""}product-lines/index.html.tse`;
          await appendTo(view, "<%= this.noSuchHelper() %>\n");
          expect(await rbFBackquote("bin/trails build 2>&1")).toMatch(
            /index\.html\.tse.*Property 'noSuchHelper' does not exist/,
          );
        });
      } finally {
        await FileUtils.rmRfAsync(root);
      }
    });
  }
});
