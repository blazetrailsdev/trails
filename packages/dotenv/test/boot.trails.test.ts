import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";

const packages = File.expandPath("../..", File.dirname(import.meta.filename));
const UNSET = { DOTENV: null, DOTENV_BOOT: null, DOTENV_FILE: null, DOTENV_LOCAL: null };

describe.concurrent(
  "a trails app with @blazetrails/dotenv in its dependencies",
  { timeout: 120_000 },
  () => {
    let root: string;

    const write = async (path: string, source: string) => {
      await FileUtils.mkdirPAsync(File.dirname(File.join(root, path)));
      await File.writeAsync(File.join(root, path), source);
    };

    const node = async (env: Record<string, string | null>, ...args: string[]) => {
      const [stdout, stderr] = await Open3.capture3(
        { ...UNSET, BUNDLE_GEMFILE: null, TRAILS_ENV: null, ...env },
        getProcessAdapter().execPath!(),
        ...args,
        { chdir: root },
      );
      expect(stderr).toBe("");
      return JSON.parse(String(stdout));
    };

    const boot = (application: string, env: Record<string, string | null> = {}) =>
      node(env, `${root}/config/${application}.ts`);

    const application = (body: string, preamble = "") => `${preamble}
import { Bundler } from "@blazetrails/ruby-compat/bundler";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";

await Bundler.require(...Trails.groups());

const read = (env) => [env["DOTENV_BOOT"], env["DOTENV_FILE"], env["DOTENV_LOCAL"]].map((v) => v ?? null);

export class Application extends Trails.Application {
  static {
    const before = read(ENV);
    Trails.Application.register(this, import.meta.dirname);
    const seen = { before, ENV: read(ENV), process: read(process.env), later: globalThis.later };
    ${body}
    console.log(JSON.stringify(seen));
  }
}
`;

    beforeAll(async () => {
      root = File.realpath(Dir.mktmpdir("dotenv-boot"));
      await write(
        "package.json",
        JSON.stringify({
          type: "module",
          dependencies: {
            "@blazetrails/dotenv": "*",
            "@blazetrails/later": "*",
            "@blazetrails/trailties": "*",
          },
        }),
      );
      await write("config.ts", "export {};\n");
      await write(".env", "DOTENV_BOOT=1\nDOTENV_FILE=.env\n");
      await write(".env.local", "DOTENV_LOCAL=1\n");
      await write(".env.development", "DOTENV_FILE=.env.development\n");
      await write(".env.test", "DOTENV_FILE=.env.test\n");
      await write("config/application.ts", application(""));
      await write(
        "config/overwrite.ts",
        application(
          `
    this.config.dotenv.overwrite = true;
    Dotenv.Trails.load();
    seen.overwritten = read(process.env);
`,
          'import { Dotenv } from "@blazetrails/dotenv";',
        ),
      );
      await write("config/load-first.ts", application("", 'import "@blazetrails/dotenv/load";'));
      await write("node_modules/@blazetrails/later/package.json", '{ "main": "index.mjs" }');
      await write(
        "node_modules/@blazetrails/later/index.mjs",
        "globalThis.later = process.env.DOTENV_BOOT ?? null;\n",
      );
      for (const name of ["activesupport", "dotenv", "ruby-compat", "trailties"]) {
        FileUtils.lnS(File.join(packages, name), `${root}/node_modules/@blazetrails/${name}`);
      }
    });

    afterAll(() => {
      FileUtils.rmRf(root);
    });

    it("has loaded .env inside the Application class body", async () => {
      const seen = await boot("application");
      expect(seen.before).toEqual([null, null, null]);
      expect(seen.ENV).toEqual(["1", ".env.development", "1"]);
      expect(seen.process).toEqual(seen.ENV);
    });

    it("skips .env.local when TRAILS_ENV is test", async () => {
      const seen = await boot("application", { TRAILS_ENV: "test" });
      expect(seen.ENV).toEqual(["1", ".env.test", null]);
      expect(seen.process).toEqual(seen.ENV);
    });

    it("overwrites a variable already set only with config.dotenv.overwrite", async () => {
      const seen = await boot("overwrite", { DOTENV_BOOT: "set" });
      expect(seen.process).toEqual(["set", ".env.development", "1"]);
      expect(seen.overwritten).toEqual(["1", ".env.development", "1"]);
    });

    it("loads after a later dependency's module body unless dotenv/load is imported", async () => {
      expect((await boot("application")).later).toBeNull();
      expect((await boot("load-first")).later).toBe("1");
    });

    it("loads .env from the working directory of a script importing dotenv/load", async () => {
      await write("script/.env", "DOTENV_BOOT=script\n");
      const source = `process.chdir("script");
await import("@blazetrails/dotenv/load");
console.log(JSON.stringify(process.env.DOTENV_BOOT));`;
      expect(await node({}, "--input-type=module", "-e", source)).toBe("script");
    });

    it("warns that dotenv/trails-now is deprecated, and loads", async () => {
      await write("now/.env", "DOTENV_BOOT=now\n");
      const source = `process.chdir("now");
const { stderr } = process;
let warned = "";
stderr.write = (chunk) => ((warned += chunk), true);
await import("@blazetrails/dotenv/trails-now");
console.log(JSON.stringify([process.env.DOTENV_BOOT, warned]));`;
      expect(await node({}, "--input-type=module", "-e", source)).toEqual([
        "now",
        '[DEPRECATION] `require "dotenv/trails-now"` is deprecated. Use `require "dotenv/load"` instead.\n',
      ]);
    });

    it.each(["index", "trails", "load"])(
      "loads when before_configuration has already run before %s is imported",
      async (name) => {
        const source = `import { runLoadHooks } from "@blazetrails/activesupport";
runLoadHooks("before_configuration", {});
await import("@blazetrails/dotenv/${name}");
const { Dotenv } = await import("@blazetrails/dotenv");
console.log(JSON.stringify([process.env.DOTENV_BOOT, Dotenv.Trails.logger._logs.length > 0]));`;
        expect(await node({}, "--input-type=module", "-e", source)).toEqual(["1", true]);
      },
    );

    it.each(["index", "dotenv", "trails", "log-subscriber", "autorestore"])(
      "evaluates %s.js as an entry module",
      async (name) => {
        const source = `await import("@blazetrails/dotenv/${name}");
const { Dotenv } = await import("@blazetrails/dotenv");
console.log(JSON.stringify([typeof Dotenv.load, Dotenv.Trails.railtieName()]));`;
        expect(await node({}, "--input-type=module", "-e", source)).toEqual([
          "function",
          "dotenv_trails",
        ]);
      },
    );
  },
);
