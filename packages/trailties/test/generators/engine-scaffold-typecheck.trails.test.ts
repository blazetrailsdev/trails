import { describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { quietly } from "@blazetrails/activesupport/testing/stream";
import { TRAILS_FRAMEWORK_ROOT } from "../support/isolation/paths.js";
import { PluginHelpers } from "../support/plugin-helpers.js";

describe("ScaffoldGeneratorEngineTypecheckTest", { timeout: 600_000 }, () => {
  for (const args of [["--mountable"], ["--full"], ["--mountable", "--api"], ["--full", "--api"]]) {
    it(`scaffold type-checks inside ${args.join(" ")} engine`, async () => {
      const root = Dir.mktmpdir("bukkits", File.join(TRAILS_FRAMEWORK_ROOT, "tmp"));
      try {
        await new PluginHelpers().withNewPlugin(`${root}/bukkits`, ...args, async () => {
          await quietly(() =>
            rbFBackquote(`bin/trails g scaffold product_line title:string;
            bin/trails db:migrate`),
          );
          expect(await rbFBackquote("bin/trails build 2>&1")).toBe("");
          if (args.includes("--api")) return;
          const view = `app/views/${args.includes("--mountable") ? "bukkits/" : ""}product-lines/index.html.tse`;
          await File.writeAsync(view, `${await File.readAsync(view)}<%= this.noSuchHelper() %>\n`);
          expect(await rbFBackquote("bin/trails build 2>&1")).toMatch(
            /index\.html\.tse.*Property 'noSuchHelper' does not exist/,
          );
        });
      } finally {
        await FileUtils.rmRfAsync(root);
      }
    });
  }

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
        expect(await rbFBackquote("bin/trails build 2>&1")).toBe("");

        await File.writeAsync(host, controller("HostsController", "this.productLinesPath()"));
        await File.writeAsync(hostMailer, mailer("HostsMailer", "this.productLinesUrl()"));
        const output = await rbFBackquote("bin/trails build 2>&1");
        expect(output).toMatch(
          /hosts-controller\.ts.*Property 'productLinesPath' does not exist on type 'HostsController'/,
        );
        expect(output).toMatch(
          /hosts-mailer\.ts.*Property 'productLinesUrl' does not exist on type 'HostsMailer'/,
        );
        expect(output).not.toMatch(/own-(controller|mailer)/);
      });
    } finally {
      await FileUtils.rmRfAsync(root);
    }
  });
});
