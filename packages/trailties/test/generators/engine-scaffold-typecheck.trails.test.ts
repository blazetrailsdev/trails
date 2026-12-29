import { describe, expect, it } from "vitest";
import ts from "typescript-5";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { IO, type PipeIO } from "@blazetrails/ruby-compat/io";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { Process } from "@blazetrails/ruby-compat/process";
import { init } from "@blazetrails/trails-tsc/ts-plugin";
import { quietly } from "@blazetrails/activesupport/testing/stream";
import { assertOutput } from "../support/console-helpers.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";

async function appendTo(file: string, text: string): Promise<void> {
  await File.writeAsync(file, `${await File.readAsync(file)}${text}`);
}

async function editorDiagnostics(): Promise<string[]> {
  const cwd = Dir.pwd();
  const { config } = ts.readConfigFile(File.join(cwd, "tsconfig.json"), ts.sys.readFile);
  const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, cwd);
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => fileNames,
    getScriptVersion: () => "1",
    getScriptSnapshot: (file) => {
      const text = ts.sys.readFile(file);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => cwd,
    getCompilationSettings: () => options,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  };
  const service = await new Promise<ts.LanguageService>((resolve) => {
    const created = init({ typescript: ts }).create({
      languageService: ts.createLanguageService(host),
      languageServiceHost: host,
      project: { getCurrentDirectory: () => cwd, refreshDiagnostics: () => resolve(created) },
      config: config.compilerOptions.plugins[0],
    });
  });
  return fileNames.flatMap((file) =>
    service.getSemanticDiagnostics(file).map((d) => {
      const before = ts.sys.readFile(file)!.slice(0, d.start).split("\n");
      const message = ts.flattenDiagnosticMessageText(d.messageText, "\n");
      return `${file.slice(cwd.length + 1)}(${before.length},${before.at(-1)!.length + 1}): error TS${d.code}: ${message}`;
    }),
  );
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
          if (args.includes("--skip-action-mailer")) {
            for (const env of ["development", "test"]) {
              await appendTo(
                `test/dummy/config/environments/${env}.ts`,
                'Trails.application.config.activeRecord.tableNamePrefix = "app_";\n',
              );
            }
          }
          await quietly(() =>
            rbFBackquote(`bin/trails g scaffold product_line title:string;
            bin/trails db:migrate`),
          );
          if (args.includes("--skip-action-mailer")) {
            await quietly(() => rbFBackquote("bin/trails g model admin/thing name:string"));
            await appendTo(
              "app/models/bukkits/admin/thing.ts",
              "const name: string | null = new Thing().name;\nvoid name;\n",
            );
            await quietly(() => rbFBackquote("bin/trails g model own_part serial:string"));
            await File.writeAsync(
              "test/dummy/app/models/part.ts",
              `import { ApplicationRecord } from "./application-record.ts";
              export class Part extends ApplicationRecord {
                static { this.tableNamePrefix = "bukkits_own_"; }
              }
              export const serial = (part: Part): string | null => part.serial;\n`,
            );
            await rbFBackquote("bin/trails db:migrate");
            await appendTo(
              "test/dummy/config/environments/test.ts",
              `import { constGet } from "@blazetrails/ruby-compat/variable";
              Trails.application.config.toPrepare(() => void constGet(Object, "Bukkits::ProductLine"));\n`,
            );
          }
          expect(await rbFBackquote("TRAILS_ENV=test bin/trails build 2>&1")).toBe("");
          expect(await File.isExistAsync("test/dummy/.trails/routes-augmentation.d.ts")).toBe(true);
          for (const file of ["constants.generated.d.ts", "imports.generated.js"]) {
            expect(await File.readAsync(`test/dummy/.trails/autoload/trails.main/${file}`)).toMatch(
              /\/app\/models\/(bukkits\/)?product-line\.[jt]s"/,
            );
          }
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

  it("does not reach an isolated engine's route helpers from its generated system test, as in Rails", async () => {
    const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    try {
      await new PluginHelpers().withNewPlugin(`${root}/bukkits`, "--mountable", async () => {
        await quietly(() =>
          rbFBackquote(`bin/trails g scaffold product_line title:string --system-tests=true;
            bin/trails db:migrate`),
        );
        const systemTest = "test/system/bukkits/product-lines.test.ts";
        expect(await File.isExistAsync(systemTest)).toBe(true);
        const errors =
          (await rbFBackquote("bin/trails build 2>&1")).match(/^test\/system\/.*$/gm) ?? [];
        expect(errors.length).toBeGreaterThan(0);
        for (const error of errors)
          expect(error).toMatch(
            /^test\/system\/bukkits\/product-lines\.test\.ts.*Property 'productLines?Url' does not exist/,
          );
      });
    } finally {
      await FileUtils.rmRfAsync(root);
    }
  });

  it("reports in the editor what trails build reports inside a --mountable engine", async () => {
    const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    try {
      await new PluginHelpers().withNewPlugin(`${root}/bukkits`, "--mountable", async () => {
        await quietly(() =>
          rbFBackquote(`bin/trails g scaffold product_line title:string;
            bin/trails g model admin/thing name:string;
            bin/trails db:migrate`),
        );
        await appendTo(
          "app/models/bukkits/admin/thing.ts",
          "export const name: string | null = new Thing().name;\n",
        );
        expect(await rbFBackquote("bin/trails build 2>&1")).toBe("");
        expect(await editorDiagnostics()).toEqual([]);

        const model = "app/models/bukkits/product-line.ts";
        const line = (await File.readAsync(model)).split("\n").length;
        await appendTo(model, "export const title: number = new ProductLine().title;\n");
        const message = "error TS2322: Type 'string | null' is not assignable to type 'number'.";
        expect(await rbFBackquote("bin/trails build 2>&1")).toContain(
          `${model}(${line},14): ${message}`,
        );
        expect(await editorDiagnostics()).toEqual([
          expect.stringContaining(`${model}(${line},14): ${message}`),
        ]);
      });
    } finally {
      await FileUtils.rmRfAsync(root);
    }
  });

  it("keeps watching after a model raises at boot, and type-checks once it is repaired", async () => {
    const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    try {
      await new PluginHelpers().withNewPlugin(
        `${root}/bukkits`,
        "--mountable",
        "--api",
        async () => {
          await quietly(() =>
            rbFBackquote("bin/trails g model admin/thing name:string; bin/trails db:migrate"),
          );
          const model = "app/models/bukkits/admin/thing.ts";
          const source = await File.readAsync(model);
          await appendTo(model, 'throw new Error("boom at load");\n');
          await IO.popen("exec bin/trails build --watch 2>&1", async (primary: PipeIO) => {
            try {
              await assertOutput("boom at load", primary, 100);
              await File.writeAsync(model, `${source}export const n: number = new Thing().name;\n`);
              await assertOutput("Type 'string | null' is not assignable", primary, 100);
            } finally {
              Process.kill("INT", primary.pid()!);
            }
          });
        },
      );
    } finally {
      await FileUtils.rmRfAsync(root);
    }
  });

  it("keeps watching after lib/bukkits.ts raises at boot, and builds once it is repaired", async () => {
    const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    try {
      await new PluginHelpers().withNewPlugin(
        `${root}/bukkits`,
        "--mountable",
        "--api",
        async () => {
          await quietly(() => rbFBackquote("bin/trails g model thing name:string"));
          await quietly(() => rbFBackquote("bin/trails db:migrate"));
          const lib = "lib/bukkits.ts";
          const source = await File.readAsync(lib);
          await appendTo(lib, 'throw new Error("boom in lib");\n');
          await appendTo(
            "app/models/bukkits/thing.ts",
            "export const n: number = new Thing().name;\n",
          );
          await IO.popen("exec bin/trails build --watch 2>&1", async (primary: PipeIO) => {
            try {
              await assertOutput("boom in lib", primary, 100);
              await File.writeAsync(lib, source);
              await assertOutput("Type 'string | null' is not assignable", primary, 100);
            } finally {
              Process.kill("INT", primary.pid()!);
            }
          });
        },
      );
    } finally {
      await FileUtils.rmRfAsync(root);
    }
  });

  it("types an isolated engine's route helpers on its own classes and the host's mounted proxy", async () => {
    const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
    try {
      await new PluginHelpers().withNewPlugin(`${root}/bukkits`, "--mountable", async () => {
        await quietly(() =>
          rbFBackquote(`bin/trails g scaffold product_line title:string;
            bin/trails db:migrate`),
        );
        const controller = (
          name: string,
          body: string,
        ) => `import { ActionController } from "@blazetrails/actionpack";

export class ${name} extends ActionController.Base {
  index() {
    return ${body};
  }
}
`;
        const host = "test/dummy/app/controllers/hosts-controller.ts";
        await File.writeAsync(
          "app/controllers/bukkits/own-controller.ts",
          controller("OwnController", "[this.productLinesPath(), this.mainApp.bukkitsPath()]"),
        );
        await File.writeAsync(
          host,
          controller("HostsController", "this.bukkits.productLinesPath()"),
        );
        const mailer = (
          name: string,
          body: string,
        ) => `import { ActionMailer } from "@blazetrails/actionmailer";

export class ${name} extends ActionMailer.Base {
  link() {
    return ${body};
  }
}
`;
        await File.writeAsync(
          "app/mailers/bukkits/own-mailer.ts",
          mailer("OwnMailer", "[this.productLinesUrl(), this.mainApp.bukkitsUrl()]"),
        );
        const hostMailer = "test/dummy/app/mailers/hosts-mailer.ts";
        await File.writeAsync(hostMailer, mailer("HostsMailer", "this.bukkits.productLinesUrl()"));
        const helperTest = (
          receiver: string,
        ) => `import { include } from "@blazetrails/activesupport";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { constGet } from "@blazetrails/ruby-compat/variable";

class LinksTest extends IntegrationTest {
  static {
    ${receiver};
  }
}

export const link = (t: LinksTest) => t.productLinesPath();
`;
        const linksTest = "test/links.test.ts";
        const included =
          'include(this, (constGet(Object, "Bukkits::Engine") as { routes(): { urlHelpers(): object } }).routes().urlHelpers())';
        await File.writeAsync(linksTest, helperTest(included));
        expect(await rbFBackquote("bin/trails build 2>&1")).toBe("");

        await File.writeAsync(linksTest, helperTest("void include"));
        await File.writeAsync(
          "app/controllers/bukkits/own-controller.ts",
          controller("OwnController", "this.bukkitsPath()"),
        );
        await File.writeAsync(
          "app/mailers/bukkits/own-mailer.ts",
          mailer("OwnMailer", "this.bukkitsUrl()"),
        );
        await File.writeAsync(host, controller("HostsController", "this.productLinesPath()"));
        await File.writeAsync(hostMailer, mailer("HostsMailer", "this.productLinesUrl()"));
        const output = await rbFBackquote("bin/trails build 2>&1");
        expect(output).toMatch(
          /hosts-controller\.ts.*Property 'productLinesPath' does not exist on type 'HostsController'/,
        );
        expect(output).toMatch(
          /hosts-mailer\.ts.*Property 'productLinesUrl' does not exist on type 'HostsMailer'/,
        );
        expect(output).toMatch(/own-controller\.ts\(5,17\): error TS2349/);
        expect(output).toMatch(/own-mailer\.ts\(5,17\): error TS2349/);
        expect(output).toMatch(/links\.test\.ts.*Property 'productLinesPath' does not exist/);
      });
    } finally {
      await FileUtils.rmRfAsync(root);
    }
  });
});
