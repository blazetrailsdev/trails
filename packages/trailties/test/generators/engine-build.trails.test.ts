import { describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { IO, type PipeIO } from "@blazetrails/ruby-compat/io";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { Process } from "@blazetrails/ruby-compat/process";
import { quietly } from "@blazetrails/activesupport/testing/stream";
import { assertOutput } from "../support/console-helpers.js";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";

async function appendTo(file: string, text: string): Promise<void> {
  await File.writeAsync(file, `${await File.readAsync(file)}${text}`);
}

describe("EngineBuildTest", { timeout: 600_000 }, () => {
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
