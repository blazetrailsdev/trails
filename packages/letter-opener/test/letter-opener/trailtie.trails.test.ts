import { afterAll, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";

const packages = File.expandPath("../../..", import.meta.dirname);

describe.concurrent(
  "a trails app with @blazetrails/letter-opener in its dependencies",
  { timeout: 120_000 },
  () => {
    const roots: string[] = [];

    const app = async (config = "") => {
      const root = File.realpath(Dir.mktmpdir("letter-opener-app"));
      roots.push(root);
      const files = {
        "package.json": JSON.stringify({
          type: "module",
          dependencies: { "@blazetrails/letter-opener": "*", "@blazetrails/trailties": "*" },
        }),
        "config.ts": "export {};\n",
        "config/application.ts": `
import { Bundler } from "@blazetrails/ruby-compat/bundler";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-mailer";

await Bundler.require(...Trails.groups());

export class Application extends Trails.Application {
  static {
    Trails.Application.register(this, import.meta.dirname);
    this.config.eagerLoad = false;
    this.config.secretKeyBase = "secret_key_base";
    this.config.actionMailer.deliveryMethod = "letterOpener";
    ${config}
  }
}
`,
        "config/environment.ts": `
import { Trails } from "@blazetrails/trailties";
import "./application.ts";

await Trails.application.initializeBang();
`,
        "Rakefile.ts": `
import { Trails } from "@blazetrails/trailties";
import "./config/application.ts";

await Trails.application.loadTasks();
`,
        "deliver.ts": `
import "./config/environment.ts";
import { Base } from "@blazetrails/actionmailer";

class UserMailer extends Base {
  welcome() {
    return this.mail({ from: "foo@example.com", to: "bar@example.com", subject: "Hello", body: "World!" });
  }
}
await UserMailer.welcome().deliverNow();
`,
        "bin/trails.ts": `
import { setAppPath } from "@blazetrails/trailties/app-path";

setAppPath("${root}/config/application.ts");
await import("@blazetrails/trailties/commands");
`,
        "tmp/letter-opener/1234/plain.html": "",
      };
      for (const [path, source] of Object.entries(files)) {
        await FileUtils.mkdirPAsync(File.dirname(File.join(root, path)));
        await File.writeAsync(File.join(root, path), source);
      }
      await FileUtils.mkdirPAsync(`${root}/node_modules/@blazetrails`);
      for (const name of ["actionmailer", "letter-opener", "ruby-compat", "trailties"]) {
        FileUtils.lnS(File.join(packages, name), `${root}/node_modules/@blazetrails/${name}`);
      }
      return root;
    };

    const node = async (root: string, ...args: string[]) => {
      const [stdout, stderr] = await Open3.capture3(
        {
          BUNDLE_GEMFILE: null,
          TRAILS_ENV: "development",
          LAUNCHY_DRY_RUN: "true",
          BROWSER: "/dev/null",
        },
        getProcessAdapter().execPath!(),
        ...args,
        { chdir: root },
      );
      expect(stderr).toBe("");
      return String(stdout);
    };

    afterAll(() => {
      for (const root of roots) FileUtils.rmRf(root);
    });

    it("opens mail sent with the letterOpener delivery method", async () => {
      const root = await app();
      expect(await node(root, "deliver.ts")).toContain(`${root}/tmp/letter-opener/`);
      const [path] = Dir.glob(`${root}/tmp/letter-opener/*_*/plain.html`);
      expect(File.read(path)).toContain("message_headers");
    });

    it("passes config.actionMailer.letterOpenerSettings to the delivery method", async () => {
      const root = await app(
        `this.config.actionMailer.letterOpenerSettings = { location: "tmp/mine", messageTemplate: "light" };`,
      );
      expect(await node(root, "deliver.ts")).toContain("tmp/mine/");
      const [path] = Dir.glob(`${root}/tmp/mine/*/plain.html`);
      expect(File.read(path)).toContain("World!");
      expect(File.read(path)).not.toContain("message_headers");
    });

    it("registers when the engine is imported before trails", async () => {
      const source = `import "@blazetrails/letter-opener/letter-opener-web";
import { Trailtie } from "@blazetrails/letter-opener/trailtie";
console.log(Trailtie.railtieName());`;
      const root = await app();
      expect(await node(root, "--input-type=module", "-e", source)).toBe(
        "letter_opener_trailtie\n",
      );
    });

    it("loads without a trailtie when Trails has no Trailtie", async () => {
      const source = `import { TopLevel } from "@blazetrails/ruby-compat/object";
TopLevel.Trails = {};
const { LetterOpener } = await import("@blazetrails/letter-opener");
console.log(LetterOpener.name);`;
      const root = await app();
      expect(await node(root, "--input-type=module", "-e", source)).toBe("LetterOpener\n");
    });

    it.each(["tmp:letter-opener", "tmp:clear"])("empties the directory in %s", async (task) => {
      const root = await app();
      await node(root, "bin/trails.ts", task);
      expect(File.isDirectory(`${root}/tmp/letter-opener`)).toBe(true);
      expect(Dir.children(`${root}/tmp/letter-opener`)).toEqual([]);
    });
  },
);
