import { Gem } from "@blazetrails/ruby-compat/gem";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { env, getProcessAdapter, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { AppBuilder, AppGenerator } from "../../lib/generators/trails/app/app-generator.js";
import { PluginGenerator } from "../../lib/generators/trails/plugin/plugin-generator.js";
import { TopLevel } from "@blazetrails/activesupport";
import { Generators } from "../../lib/generators.js";
import { RAILS_VERSION, VERSION } from "../../lib/gem-version.js";
import { runAppUpdate } from "./generators-test-helper.js";
import { expectWorkspaceRanges } from "../support/workspace-ranges.js";

describe("AppGenerator (trails-only)", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = File.join(Dir.tmpdir(), `trails-app-generator-${SecureRandom.hex(8)}`);
    FileUtils.mkdirP(tmpDir);
  });

  const startDir = process.cwd();
  afterEach(() => {
    process.chdir(startDir);
    FileUtils.rmRf(tmpDir);
  });

  it("bootstraps a --dev app in the app's own directory, on the checkout's packages", async () => {
    const generator = new AppGenerator(
      ["my-app"],
      { dev: true, skipHotwire: true, skipSolid: true },
      { destinationRoot: tmpDir },
    );
    const app = File.join(tmpDir, "my-app");
    const commands: string[] = [];
    generator.installCommand = async (command: string) => {
      commands.push(command);
      const { dependencies } = JSON.parse(File.read(File.join(app, "package.json"))) as {
        dependencies: Record<string, string>;
      };
      expect(Object.keys(dependencies)).toEqual(
        expect.arrayContaining(["@blazetrails/trailties", "@blazetrails/thor"]),
      );
      const workspace = File.read(File.join(app, "pnpm-workspace.yaml"));
      const checkout = Generators.TRAILS_DEV_PATH;
      expect(workspace).toContain(`"@blazetrails/thor": "link:${checkout}/packages/thor"`);
      expect(workspace).toContain(`"vitest": "link:${checkout}/node_modules/vitest"`);
    };
    const exit = vi.spyOn(getProcessAdapter(), "exit").mockImplementation(() => {
      throw new RangeError("exit");
    });
    try {
      await expect(generator.invokeAll()).rejects.toThrow("exit");
    } finally {
      exit.mockRestore();
    }
    expect(commands).toEqual(["install", `exec trails new ${File.realpath(app)}`]);
  });

  it("sourceRoot names the existing templates directory", async () => {
    const root = (await AppGenerator.sourceRoot()) as string;
    expect(root.endsWith("/generators/trails/app/templates")).toBe(true);
    expect(await File.isDirectory(root)).toBe(true);
  });

  it("formats what `trails generate` writes unless ESLint is skipped", async () => {
    for (const [name, options, formats] of [
      ["linted", {}, true],
      ["unlinted", { skipEslint: true }, false],
    ] as const) {
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      const development = await File.readAsync(
        File.join(tmpDir, name, "config/environments/development.ts"),
      );
      expect(
        development.includes(
          "\n  this.config.generators().applyEslintAutocorrectAfterGenerateBang();\n",
        ),
        name,
      ).toBe(formats);
    }
  });

  it("gives an app's and a plugin's bin/eslint RuboCop's --fail-level=E", async () => {
    for (const [name, generatorClass] of [
      ["app", AppGenerator],
      ["bukkits", PluginGenerator],
    ] as const) {
      const root = File.join(tmpDir, name);
      await new generatorClass([root], { skipInstall: true }).invokeAll();
      const bin = path.join(root, "node_modules/.bin");
      fs.mkdirSync(bin, { recursive: true });
      const script = '#!/bin/sh\necho "$@"\n';
      fs.writeFileSync(path.join(bin, "eslint"), `${script}exit $ESLINT_STATUS\n`, { mode: 0o755 });
      fs.writeFileSync(path.join(bin, "prettier"), script, { mode: 0o755 });
      const run = (status: number, ...args: string[]) =>
        spawnSync(getProcessAdapter().execPath!(), ["bin/eslint", ...args, "a.ts"], {
          cwd: root,
          encoding: "utf8",
          env: { PATH: env.PATH, ESLINT_STATUS: String(status) },
        });
      expect(run(1).status, name).toBe(1);
      const offense = run(1, "--fail-level=E");
      expect(offense.stdout, name).not.toContain("--fail-level");
      expect(offense.stdout, name).toContain("--exit-on-fatal-error");
      expect(offense.status, name).toBe(0);
      expect(run(2, "--fail-level=E").status, name).toBe(2);
    }
  });

  it("adds image-processing to package.json unless Active Storage is skipped", async () => {
    const dependencies = async (name: string, options: object) => {
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      return (
        JSON.parse(await File.readAsync(File.join(tmpDir, name, "package.json"))) as {
          dependencies: Record<string, string>;
        }
      ).dependencies;
    };
    expect(await dependencies("with-storage", {})).toHaveProperty("@blazetrails/image-processing");
    const { dependencies: backends } = JSON.parse(
      await File.readAsync(
        File.join(import.meta.dirname, "../../../image-processing/package.json"),
      ),
    ) as { dependencies: Record<string, string> };
    expect(backends).toHaveProperty("wasm-vips");
    expect(await dependencies("without-storage", { skipActiveStorage: true })).not.toHaveProperty(
      "@blazetrails/image-processing",
    );
  });

  it("wires vite-plugin-trails unless the asset pipeline is skipped", async () => {
    for (const [name, options, wired] of [
      ["with-pipeline", {}, true],
      ["without-pipeline", { skipAssetPipeline: true }, false],
      ["api", { api: true }, false],
      ["in-process", { skipAssetPipeline: true, devServer: "in-process" }, true],
    ] as const) {
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      for (const file of ["package.json", "vite.config.ts"]) {
        const text = await File.readAsync(File.join(tmpDir, name, file));
        expect(text.includes("@blazetrails/vite-plugin-trails"), `${name} ${file}`).toBe(wired);
      }
      expect(await File.readAsync(File.join(tmpDir, name, "vite.config.ts"))).toContain(
        wired ? "plugins: [\n    trailsPlugin(" : "plugins: [\n  ],",
      );
      const helper = await File.readAsync(File.join(tmpDir, name, "test/test-helper.ts"));
      expect(helper.includes("setLoadImporter"), name).toBe(!wired);
    }
  });

  it("builds the Vite test assets in the global setup of an app with vite-trails", async () => {
    for (const [name, options, built] of [
      ["with-vite", {}, true],
      ["without-javascript", { skipJavascript: true }, true],
      ["without-either", { skipJavascript: true, skipAssetPipeline: true }, false],
    ] as const) {
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      const setup = await File.readAsync(File.join(tmpDir, name, "test/global-setup.ts"));
      expect(setup.includes("ViteAssets"), name).toBe(built);
    }
  });

  it("gives an app without JavaScript vite-trails for its stylesheets", async () => {
    for (const [name, options, wired] of [
      ["with-vite", {}, false],
      ["without-javascript", { skipJavascript: true }, true],
      ["esbuild", { javascript: "esbuild" }, true],
      ["without-either", { skipJavascript: true, skipAssetPipeline: true }, false],
      ["api", { api: true }, false],
      ["dummy", { skipJavascript: true, dummyPath: "test/dummy" }, false],
    ] as const) {
      const app = File.join(tmpDir, name);
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      const { dependencies, devDependencies } = JSON.parse(
        await File.readAsync(File.join(app, "package.json")),
      );
      expect(Object.hasOwn(dependencies, "@blazetrails/vite-trails"), name).toBe(
        wired || name === "with-vite",
      );
      expect(Object.hasOwn(devDependencies, "vite-plugin-ruby"), name).toBe(wired);
      expect(File.isExist(File.join(app, "config/vite.json")), name).toBe(wired);
      expect(File.isExist(File.join(app, "bin/vite")), name).toBe(wired);
      const viteConfig = await File.readAsync(File.join(app, "vite.config.ts"));
      expect(viteConfig.includes("RubyPlugin(),"), name).toBe(wired);
      expect(viteConfig.includes("rollupOptions"), name).toBe(!wired);
    }
    expect(
      JSON.parse(await File.readAsync(File.join(tmpDir, "without-javascript/config/vite.json"))),
    ).toEqual(
      JSON.parse(
        (
          await File.readAsync(
            File.join(
              import.meta.dirname,
              "../../../vite-trails/templates/config/trails-vite.json",
            ),
          )
        ).replace("app/frontend", "app/javascript"),
      ),
    );
  });

  it("gives each Dockerfile step that boots the app a dummy secret", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    const boots = (await File.readAsync(File.join(tmpDir, "my-app/Dockerfile")))
      .split("\n")
      .filter((line) => /run build|trails build|assets:precompile/.test(line));
    expect(boots).toHaveLength(3);
    for (const line of boots) expect(line).toContain("SECRET_KEY_BASE_DUMMY=1 ");
  });

  it("links vite-plugin-trails as it links trails under dev", async () => {
    const generator = new AppGenerator(["dev"], { dev: true }, { destinationRoot: tmpDir });
    const [plugin, trails] = ["vite-plugin-trails", "trails"].map((name) =>
      generator["packageEntries"]().find((e) => e.name === `@blazetrails/${name}`)!,
    );
    expect(Object.keys(plugin.options)).not.toEqual([]);
    expect(Object.keys(plugin.options)).toEqual(Object.keys(trails.options));
  });

  it("writes the dependency ranges the workspace's own manifests declare", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    await expectWorkspaceRanges(
      JSON.parse(await File.readAsync(File.join(tmpDir, "my-app", "package.json"))),
    );
  });

  it("ignores public/assets unless the app is API only", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    expect(await File.readAsync(File.join(tmpDir, "my-app/.gitignore"))).toContain(
      "!/tmp/storage/.keep\n\n/public/assets\n\n*.tsbuildinfo\n",
    );
  });

  it("writes a one-process app with --dev-server=in-process, and the two-process one without", async () => {
    const generate = async (name: string, options: object) => {
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      const read = (file: string) => File.readAsync(File.join(tmpDir, name, file));
      return {
        dev: ["bin/dev", "Procfile.dev"].map((file) => File.isExist(File.join(tmpDir, name, file))),
        vite: await read("vite.config.ts"),
        setup: await read("bin/setup"),
        readme: await read("README.md"),
      };
    };

    const standard = await generate("standard", {});
    expect(standard.dev).toEqual([true, true]);
    expect(standard.vite).toContain("plugins: [\n    trailsPlugin(),\n  ],");
    expect(standard.setup).toContain('process.execve("bin/dev", ["bin/dev"]');
    expect(standard.readme).toContain("    bin/setup\n    bin/dev\n");

    const inProcess = await generate("in-process", { devServer: "in-process" });
    expect(inProcess.dev).toEqual([false, false]);
    expect(inProcess.vite).toContain("plugins: [\n    trailsPlugin({ server: true }),\n  ],");
    expect(inProcess.setup).toContain('process.execve("bin/trails", ["bin/trails", "server"]');
    expect(inProcess.readme).toContain("    bin/setup\n    bin/trails server\n");
    expect(inProcess.readme).toContain("| `bin/trails server`                   | Start the");
    expect(inProcess.readme).toContain("Run `bin/trails build --watch` beside it");
    expect(inProcess.readme).not.toContain("bin/dev");
  });

  it("gives a Vite app its app/javascript before vite:install has run", async () => {
    for (const [name, options, present] of [
      ["vite", {}, true],
      ["skipped", { skipJavascript: true }, false],
    ] as const) {
      const root = File.join(tmpDir, name);
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, ...options },
        { destinationRoot: root },
      ).invokeAll();
      expect(File.isExist(File.join(root, "my-app/app/javascript"))).toBe(present);
    }
  });

  it("leaves no Procfile.dev where vite:install wrote one into a one-process app", async () => {
    const generator = new AppGenerator(
      ["my-app"],
      { skipInstall: true, devServer: "in-process" },
      { destinationRoot: tmpDir },
    );
    const proto = generator as unknown as { runJavascript(): Promise<void> };
    proto.runJavascript = () =>
      File.writeAsync(File.join(tmpDir, "my-app/Procfile.dev"), "vite: bin/vite dev\n").then(
        () => undefined,
      );
    await generator.invokeAll();
    expect(File.isExist(File.join(tmpDir, "my-app/Procfile.dev"))).toBe(false);
  });

  it("installs pnpm in the Dockerfile through corepack or npm by the pnpm version", async () => {
    for (const [version, install] of [
      [
        "9.15.0",
        "RUN npm install -g corepack && corepack enable && corepack prepare pnpm@$PNPM_VERSION --activate",
      ],
      ["1.9.0", "RUN npm install -g pnpm@$PNPM_VERSION"],
    ]) {
      const root = File.join(tmpDir, version);
      const generator = new AppGenerator(
        ["my-app"],
        { skipInstall: true, javascript: "esbuild" },
        { destinationRoot: root },
      );
      Object.assign(generator, { dockerfilePnpmVersion: async () => version });
      await generator.invokeAll();
      const dockerfile = await File.readAsync(File.join(root, "my-app/Dockerfile"));
      expect(dockerfile).toContain(`ARG PNPM_VERSION=${version}\n${install}\n`);
      expect(dockerfile).toContain(
        "COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./\nRUN pnpm install --frozen-lockfile\n",
      );
    }
  });

  it("ships Prettier beside ESLint unless --skip-eslint is passed", async () => {
    for (const [skipEslint, present] of [
      [false, true],
      [true, false],
    ]) {
      const root = File.join(tmpDir, String(skipEslint));
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, skipEslint },
        { destinationRoot: root },
      ).invokeAll();
      const app = File.join(root, "my-app");
      const pkg = JSON.parse(await File.readAsync(File.join(app, "package.json")));
      expect(pkg.devDependencies.prettier != null).toBe(present);
      expect(pkg.devDependencies["eslint-config-prettier"] != null).toBe(present);
      expect(await File.isExistAsync(File.join(app, ".prettierrc.json"))).toBe(present);
      expect(await File.isExistAsync(File.join(app, ".prettierignore"))).toBe(present);
      const eslintConfig = File.join(app, "eslint.config.mjs");
      expect(
        (await File.isExistAsync(eslintConfig)) &&
          /eslintConfigPrettier,\n\]\);/.test(await File.readAsync(eslintConfig)),
      ).toBe(present);
    }
  });

  it("templates read the generator's node version", async () => {
    const before = env.NODE_VERSION;
    setEnv("NODE_VERSION", "1.2.3");
    try {
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true },
        { destinationRoot: tmpDir },
      ).invokeAll();
    } finally {
      setEnv("NODE_VERSION", before);
    }
    const read = (file: string) => File.readAsync(File.join(tmpDir, "my-app", file));
    expect(await read(".node-version")).toBe("1.2.3\n");
    expect(await read("Dockerfile")).toContain("ARG NODE_VERSION=1.2.3\n");
  });

  it("installs the CI packages in both test jobs, and has no step without one", async () => {
    const ci = async (name: string, options: object) => {
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      return File.readAsync(File.join(tmpDir, name, ".github/workflows/ci.yml"));
    };
    const step = (packages: string) =>
      `    steps:\n      - name: Install packages\n        run: sudo apt-get update && sudo apt-get install --no-install-recommends -y ${packages}\n\n      - name: Checkout code\n`;
    const postgres = await ci("with-packages", { database: "postgresql" });
    expect(postgres.split(step("libpq-dev libvips node-gyp"))).toHaveLength(3);
    const bare = await ci("without-packages", { skipActiveRecord: true, javascript: "bun" });
    expect(bare).not.toContain("Install packages");
  });

  it("converts Windows line endings in the Dockerfile where a bin file has them", async () => {
    const generate = () =>
      new AppGenerator(
        ["my-app"],
        { skipInstall: true, force: true },
        { destinationRoot: tmpDir },
      ).invokeAll();
    const dockerfile = () => File.readAsync(File.join(tmpDir, "my-app/Dockerfile"));
    await generate();
    expect(await dockerfile()).not.toContain("# Adjust binfiles");
    File.write(File.join(tmpDir, "my-app/bin/extra"), "#!/usr/bin/env node\r\n");
    process.chdir(startDir);
    await generate();
    expect(await dockerfile()).toContain(
      '# Adjust binfiles to be executable on Linux\nRUN sed -i "s/\\r$//g" bin/*\n',
    );
  });

  it("stops the commands bin/dev started, not only their shells", { timeout: 60_000 }, async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    const app = File.join(tmpDir, "my-app");
    const command = (name: string) =>
      `node -e "require('fs').writeFileSync('${name}.pid', String(process.pid)); setInterval(() => {}, 1000)" ; true`;
    const alive = (pid: number) => {
      try {
        return process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 400 && !done(); i++) await new Promise((r) => setTimeout(r, 50));
    };
    const pidOf = (name: string) => {
      const file = File.join(app, `${name}.pid`);
      return File.isExist(file) ? Number(File.read(file)) : 0;
    };

    for (const stop of ["SIGINT", "SIGTERM", "a command exits"] as const) {
      File.write(
        File.join(app, "Procfile.dev"),
        `one: ${command("one")}\ntwo: ${command("two")}\n`,
      );
      FileUtils.rmF([File.join(app, "one.pid"), File.join(app, "two.pid")]);
      const dev = spawn("node", ["bin/dev"], { cwd: app, stdio: "ignore" });
      const exited = new Promise((resolve) => dev.on("exit", resolve));
      await until(() => pidOf("one") > 0 && pidOf("two") > 0);
      const pids = [pidOf("one"), pidOf("two")];
      expect(pids.every(alive)).toBe(true);
      try {
        if (stop === "a command exits") process.kill(pids[0], "SIGKILL");
        else dev.kill(stop);
        await exited;
        await until(() => !pids.some(alive));
        expect(pids.map(alive)).toEqual([false, false]);
      } finally {
        for (const pid of pids) if (alive(pid)) process.kill(pid, "SIGKILL");
        dev.kill("SIGKILL");
      }
    }
  });

  it("imports config by a relative specifier from bin/trails and bin/ci", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    const read = (file: string) => File.readAsync(File.join(tmpDir, "my-app", file));
    expect(await read("bin/trails")).toContain("await import(`../config/boot${ext}`);");
    const ci = File.join(tmpDir, "my-app/config/ci.ts");
    await File.writeAsync(File.join(tmpDir, "my-app/config/boot.ts"), "console.log('boot');\n");
    await File.writeAsync(ci, "console.log('ci');\n");
    const run = spawnSync("node", ["bin/ci"], {
      cwd: File.join(tmpDir, "my-app"),
      encoding: "utf8",
    });
    expect(run.stdout).toBe("boot\nci\n");
  });

  it("writes a Dockerfile whose runtime stage runs the compiled server without dev dependencies", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    const dockerfile = await File.readAsync(File.join(tmpDir, "my-app/Dockerfile"));
    expect(dockerfile).toContain("../node_modules/.bin/trails build --no-check");
    expect(dockerfile).toContain("RUN pnpm prune --prod");
    expect(dockerfile).toContain("COPY --from=build /app/dist /app\n");
    expect(dockerfile).toContain("COPY --from=build /app/node_modules /app/node_modules\n");
    expect(dockerfile).toContain(
      'CMD ["node", "--no-experimental-strip-types", "node_modules/@blazetrails/rackup/bin/rackup.js", "config.js"]',
    );
    expect(dockerfile).not.toContain("config.ts");
    expect(dockerfile.indexOf("assets:precompile")).toBeLessThan(dockerfile.indexOf("-C dist"));
    const entrypoint = await File.readAsync(File.join(tmpDir, "my-app/bin/docker-entrypoint"));
    expect(entrypoint).toContain(
      '[ "${@: -2:1}" == "node_modules/@blazetrails/rackup/bin/rackup.js" ] && [ "${@: -1:1}" == "config.js" ]',
    );
  });

  it("generates action cable files by default", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();

    const cable = fs.readFileSync(path.join(tmpDir, "my-app/config/cable.ts"), "utf-8");
    expect(cable).toContain('adapter: "redis"');
    expect(cable).toContain('channelPrefix: "my_app_production"');
    expect(fs.existsSync(path.join(tmpDir, "my-app/app/channels"))).toBe(false);
    const pkg = JSON.parse(fs.readFileSync(path.join(tmpDir, "my-app/package.json"), "utf-8"));
    expect(pkg.dependencies["@blazetrails/trails"]).toBeDefined();
    expect(pkg.dependencies["@blazetrails/solid-queue"]).toBeDefined();
  });

  it("adds @blazetrails/sqlite3 only for a sqlite3 database", async () => {
    for (const [database, expected] of [
      ["sqlite3", true],
      ["postgresql", false],
    ] as const) {
      const root = path.join(tmpDir, database);
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, database },
        { destinationRoot: root },
      ).invokeAll();
      const pkg = JSON.parse(fs.readFileSync(path.join(root, "my-app/package.json"), "utf-8"));
      expect(pkg.dependencies["@blazetrails/sqlite3"] !== undefined).toBe(expected);
    }
  });

  it("writes environment files with no node: import and no process reference", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    for (const name of ["development", "test", "production"]) {
      const source = await File.readAsync(
        File.join(tmpDir, `my-app/config/environments/${name}.ts`),
      );
      expect(source).not.toMatch(/from "node:/);
      expect(source).not.toMatch(/\bprocess\./);
    }
  });

  it("writes an inflections initializer whose commented example imports a real export", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    const source = await File.readAsync(
      File.join(tmpDir, "my-app/config/initializers/inflections.ts"),
    );
    const [, names] = source.match(/import \{ (\w+) \} from "@blazetrails\/activesupport"/)!;
    const activesupport: Record<string, unknown> = await import("@blazetrails/activesupport");
    expect(activesupport[names]).toBe(activesupport.inflections);
  });

  it("writes config/boot.ts and imports it first from config/application.ts", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, database: "sqlite" },
      { destinationRoot: tmpDir },
    ).invokeAll();
    expect(fs.existsSync(path.join(tmpDir, "my-app/config/boot.ts"))).toBe(true);
    expect(fs.readFileSync(path.join(tmpDir, "my-app/config/application.ts"), "utf8")).toMatch(
      /^import "\.\/boot\.ts";\n/,
    );
  });

  it("turns the compile cache on in config/boot.ts where dependOnBootsnap holds", async () => {
    const boot = async (options: object) => {
      const root = fs.mkdtempSync(path.join(tmpDir, "boot-"));
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, database: "sqlite", ...options },
        { destinationRoot: root },
      ).invokeAll();
      return path.join(root, "my-app/config/boot.ts");
    };
    const file = await boot({});
    expect(fs.readFileSync(file, "utf8")).toContain(
      'enableCompileCache(File.expandPath("../tmp/cache/compile-cache", import.meta.dirname));\n',
    );
    for (const options of [{ skipBootsnap: true }, { dev: true }]) {
      expect(fs.readFileSync(await boot(options), "utf8")).not.toContain("ompileCache");
    }
  });

  it("boots and builds its views under plain node, with no loader", async () => {
    const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const root = fs.mkdtempSync(path.join(packageDir, "tmp-plain-node-"));
    try {
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, skipJavascript: true, database: "sqlite" },
        { destinationRoot: root },
      ).invokeAll();
      const app = path.join(root, "my-app");
      fs.mkdirSync(path.join(app, "node_modules/@blazetrails"), { recursive: true });
      const { dependencies } = JSON.parse(fs.readFileSync(path.join(app, "package.json"), "utf8"));
      const meta = JSON.parse(
        fs.readFileSync(path.resolve(packageDir, "../trails/package.json"), "utf8"),
      );
      for (const name of new Set([
        ...Object.keys(dependencies),
        ...Object.keys(meta.dependencies),
      ])) {
        if (!name.startsWith("@blazetrails/")) continue;
        fs.symlinkSync(
          path.resolve(packageDir, "..", name.slice("@blazetrails/".length)),
          path.join(app, "node_modules", name),
        );
      }
      const node = (args: string[], cwd = app) =>
        spawnSync(getProcessAdapter().execPath!(), args, {
          cwd,
          encoding: "utf8",
          env: { PATH: "", NODE_ENV: "test" },
        });

      const routes = node([path.join(app, "bin", "trails"), "routes"]);
      expect(routes.stderr).toBe("");
      expect(routes.status).toBe(0);

      const fromSubdirectory = node(
        [path.join(app, "bin", "trails"), "routes"],
        path.join(app, "app", "models"),
      );
      expect(fromSubdirectory.stderr).toBe("");
      expect(fromSubdirectory.status).toBe(0);

      const views = node([
        path.join(packageDir, "node_modules/@blazetrails/trails-tsc/bin/trails-tsc-views.js"),
        "build",
        "--views",
        "app/views",
      ]);
      expect(views.stderr).toBe("");
      expect(views.status).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 120_000);

  it("builds with trails-tsc against db/schema.ts so models need no declares", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, database: "sqlite" },
      { destinationRoot: tmpDir },
    ).invokeAll();

    const pkg = JSON.parse(File.read(File.join(tmpDir, "my-app", "package.json")));
    expect(pkg.scripts.build).toBe("trails build && cp -R bin dist/");
    expect(pkg.devDependencies["@blazetrails/activerecord-cli"]).toBeDefined();
    expect(File.isExist(File.join(tmpDir, "my-app", "db", "schema.ts"))).toBe(false);
  });

  it("writes a release Trails version as an npm tilde range and a prerelease exactly", () => {
    const generator = new AppGenerator(["my-app"], {}, { destinationRoot: tmpDir });
    const specifier = (v: string) =>
      (
        generator as unknown as { trailsVersionSpecifier(v: unknown): unknown }
      ).trailsVersionSpecifier(new Gem.Version(v));
    expect(specifier("1.2.3")).toBe("~1.2.3");
    expect(specifier("1.2.3.pre4")).toBe("1.2.3-pre4");
    expect(specifier("1.2.3.4")).toEqual(["~1.2.3", ">=1.2.3.4"]);
  });

  it("pins every @blazetrails package to the generating version", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, database: "sqlite" },
      { destinationRoot: tmpDir },
    ).invokeAll();

    const pkg = JSON.parse(File.read(File.join(tmpDir, "my-app", "package.json")));
    const entries = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).filter(
      ([name]) => name.startsWith("@blazetrails/"),
    );
    const names = entries.map(([name]) => name.replace("@blazetrails/", ""));
    expect(names).toEqual(
      expect.arrayContaining(["trails", "vite-trails", "turbo", "stimulus", "vite-plugin-trails"]),
    );
    const version = VERSION.STRING.replace(`.${VERSION.PRE}`, `-${VERSION.PRE}`);
    expect(new Set(entries.map(([, specifier]) => specifier))).toEqual(new Set([version]));
  });

  it("refuses --edge, --main and --master before it writes a file", async () => {
    for (const generatorClass of [AppGenerator, PluginGenerator]) {
      for (const flag of ["--edge", "--main", "--master"]) {
        const root = File.join(tmpDir, `${generatorClass.name}${flag}`);
        await expect(
          generatorClass.start([root, flag, "--skip-install"], { debug: true }),
          flag,
        ).rejects.toThrow(/published versions only.*use --dev/);
        expect(File.isExist(root), flag).toBe(false);
      }
    }
  });

  it("--dev points every @blazetrails package at the local checkout", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, database: "sqlite", dev: true },
      { destinationRoot: tmpDir },
    ).invokeAll();

    const trailties = File.join(Generators.TRAILS_DEV_PATH, "packages", "trailties");
    const trails = File.join(Generators.TRAILS_DEV_PATH, "packages", "trails");
    const pkg = JSON.parse(File.read(File.join(tmpDir, "my-app", "package.json")));
    expect(pkg.dependencies["@blazetrails/trails"]).toBe(`file:${trails}`);
    expect(pkg.devDependencies["@blazetrails/trails-tsc"]).toMatch(/^file:.*trails-tsc$/);
    const workspace = File.read(File.join(tmpDir, "my-app", "pnpm-workspace.yaml"));
    expect(workspace).toContain(`  "@blazetrails/trailties": "link:${trailties}"`);
    expect(workspace).toContain(`  "@blazetrails/trails": "link:${trails}"`);
    expect(workspace).toContain(`  "@blazetrails/arel": "link:`);
    expect(workspace).toContain(
      'allowBuilds:\n  "@parcel/watcher": false\n  better-sqlite3: true\n  esbuild: true\n',
    );
  });

  it("without --dev keeps the version entries and writes no pnpm-workspace.yaml", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, database: "sqlite", packageManager: "npm" },
      { destinationRoot: tmpDir },
    ).invokeAll();

    const pkg = JSON.parse(File.read(File.join(tmpDir, "my-app", "package.json")));
    expect(pkg.dependencies["@blazetrails/trails"]).toBe(
      `${VERSION.MAJOR}.${VERSION.MINOR}.${VERSION.TINY}-${VERSION.PRE}`,
    );
    expect(pkg.dependencies["@blazetrails/trailties"]).toBeUndefined();
    expect(pkg.dependencies["@blazetrails/activerecord"]).toBeUndefined();
    expect(pkg.dependencies["@blazetrails/rackup"]).toBe(
      `${VERSION.MAJOR}.${VERSION.MINOR}.${VERSION.TINY}-${VERSION.PRE}`,
    );
    expect(File.isExist(File.join(tmpDir, "my-app", "pnpm-workspace.yaml"))).toBe(false);
  });

  it("hoists every @blazetrails package the templates import under pnpm", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, database: "sqlite" },
      { destinationRoot: tmpDir },
    ).invokeAll();

    const workspace = File.read(File.join(tmpDir, "my-app", "pnpm-workspace.yaml"));
    expect(workspace).toContain('publicHoistPattern:\n  - "@blazetrails/*"\n');
    expect(workspace).not.toContain("overrides:");
  });

  it("guards each namespaced environment setting the way the Rails templates do", async () => {
    await new AppGenerator(
      ["my-app"],
      {
        skipInstall: true,
        database: "sqlite",
        api: true,
        skipActiveRecord: true,
        skipActionMailer: true,
      },
      { destinationRoot: tmpDir },
    ).invokeAll();

    const read = (env: string) =>
      File.read(File.join(tmpDir, "my-app", "config", "environments", `${env}.ts`));
    for (const env of ["development", "test", "production"]) {
      expect(read(env)).not.toMatch(/actionController\.performCaching = true/);
      expect(read(env)).not.toMatch(/activeRecord|actionMailer|activeStorage/);
    }
    expect(read("development")).toMatch(/actionController\.performCaching = false/);
    expect(read("production")).toMatch(/this\.config\.i18n\.fallbacks = true;/);
    expect(read("production")).toMatch(/this\.config\.logger = TaggedLogging\.logger\(STDOUT\);/);
  });

  it("generates an app with Active Job on unless --skip-active-job is passed", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();

    expect(File.isExist(File.join(tmpDir, "my-app", "app", "jobs", "application-job.ts"))).toBe(
      true,
    );
    expect(
      File.read(File.join(tmpDir, "my-app", "config", "environments", "development.ts")),
    ).toMatch(/this\.config\.activeJob\.verboseEnqueueLogs = true;/);

    await new AppGenerator(
      ["skipped-app"],
      { skipInstall: true, skipActiveJob: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    expect(File.isExist(File.join(tmpDir, "skipped-app", "app", "jobs"))).toBe(false);
  });

  it("keeps skipEslint nil when not passed, distinct from an explicit false", () => {
    const build = (o: { skipEslint?: boolean } = {}) =>
      new AppGenerator(["my-app"], { skipInstall: true, ...o }, { destinationRoot: tmpDir });
    expect(build().options.skipEslint).toBeUndefined();
    expect(build({ skipEslint: false }).options.skipEslint).toBe(false);
  });

  it("writes bin/eslint executable, as bin/trails is", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    expect(File.stat(File.join(tmpDir, "my-app", "bin", "eslint")).mode & 0o777).toBe(0o755);
  });

  it("the generated CI workflow lints with ESLint unless --skip-eslint", async () => {
    const ci = async (opts: Record<string, unknown>): Promise<string> => {
      const dir = File.join(tmpDir, SecureRandom.hex(4));
      FileUtils.mkdirP(dir);
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, database: "postgresql", ...opts },
        { destinationRoot: dir },
      ).invokeAll();
      return File.read(File.join(dir, "my-app", ".github", "workflows", "ci.yml"));
    };

    const content = await ci({});
    expect(content).toMatch(/ {2}lint:\n[^]*run: bin\/eslint --format stylish\n\n {2}test:/);
    expect(content).toMatch(/DATABASE_URL: postgres:\/\/postgres:postgres@localhost:5432/);
    expect(content).toMatch(/run: bin\/trails db:test:prepare test\n/);
    expect(await ci({ skipEslint: true })).not.toMatch(/lint:|eslint/);
    expect(await ci({ skipTest: true })).not.toMatch(/test:\s*runs-on/);
  });

  it("dispatches cifiles through a top-level AppBuilder when one is defined", async () => {
    const calls: string[] = [];
    TopLevel.AppBuilder = class extends AppBuilder {
      override async cifiles(): Promise<void> {
        calls.push("cifiles", (this as unknown as { appPath: string }).appPath);
      }
    };
    try {
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, database: "sqlite" },
        { destinationRoot: tmpDir },
      ).invokeAll();
    } finally {
      delete TopLevel.AppBuilder;
    }
    expect(calls).toEqual(["cifiles", "my-app"]);
    expect(File.isExist(File.join(tmpDir, "my-app", ".github", "workflows", "ci.yml"))).toBe(false);
  });

  it("runs a standalone top-level AppBuilder's own constructor and class fields", async () => {
    const seen: unknown[] = [];
    TopLevel.AppBuilder = class {
      marker = "field";
      constructor(generator: unknown) {
        seen.push(generator instanceof AppGenerator);
      }
      async cifiles(this: { marker: string }): Promise<void> {
        seen.push(this.marker);
      }
    };
    try {
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, database: "sqlite" },
        { destinationRoot: tmpDir },
      ).invokeAll();
    } finally {
      delete TopLevel.AppBuilder;
    }
    expect(seen).toEqual([true, "field"]);
  });

  it("includes ActionMethods into a top-level AppBuilder that does not subclass trails' AppBuilder", async () => {
    let kept: unknown = null;
    TopLevel.AppBuilder = class {
      async cifiles(this: {
        emptyDirectory(d: string): unknown;
        emptyDirectoryWithKeepFile(d: string): Promise<unknown>;
      }): Promise<void> {
        await this.emptyDirectory("custom-ci");
        kept = await this.emptyDirectoryWithKeepFile("custom-keep");
      }
    };
    try {
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, database: "sqlite" },
        { destinationRoot: tmpDir },
      ).invokeAll();
    } finally {
      delete TopLevel.AppBuilder;
    }
    expect(File.isDirectory(File.join(tmpDir, "my-app", "custom-ci"))).toBe(true);
    expect(File.isExist(File.join(tmpDir, "my-app", "custom-keep", ".keep"))).toBe(true);
    expect(kept).toBe("custom-keep/.keep");
    expect(File.isExist(File.join(tmpDir, "my-app", ".github"))).toBe(false);
  });

  it("honors the skip options create_* guards read", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, skipGit: true, skipActiveRecord: true, skipTest: true, dummyApp: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    const exists = (file: string) => File.isExist(File.join(tmpDir, "my-app", file));
    expect(exists(".gitignore")).toBe(false);
    expect(exists(".gitattributes")).toBe(false);
    expect(exists("config/database.ts")).toBe(false);
    expect(exists("db/seeds.ts")).toBe(false);
    expect(exists("test/test-helper.ts")).toBe(false);
    expect(exists("Dockerfile")).toBe(false);
  });

  it("writes the system test keep file unless skipKeeps", async () => {
    await new AppGenerator(
      ["kept"],
      { skipInstall: true, devcontainer: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    await new AppGenerator(
      ["bare"],
      { skipInstall: true, skipKeeps: true, devcontainer: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    expect(File.isExist(File.join(tmpDir, "kept/test/system/.keep"))).toBe(true);
    expect(File.isExist(File.join(tmpDir, "bare/test/system/.keep"))).toBe(false);
    expect(File.isExist(File.join(tmpDir, "bare/test/application-system-test-case.ts"))).toBe(true);
  });

  it("writes no system test files without a devcontainer", async () => {
    await new AppGenerator(
      ["plain"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    expect(File.isExist(File.join(tmpDir, "plain/test/system/.keep"))).toBe(false);
    expect(File.isExist(File.join(tmpDir, "plain/test/application-system-test-case.ts"))).toBe(
      false,
    );
  });

  it.each([{ skipJavascript: true }, { javascript: "bun" }])(
    "writes a Node version for the runtime when %o",
    async (options) => {
      await new AppGenerator(
        ["runtime"],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      expect(File.read(File.join(tmpDir, "runtime/.node-version"))).toMatch(/^\d+\.\d+\.\d+\n?$/);
      expect(File.read(File.join(tmpDir, "runtime/Dockerfile"))).toMatch(
        /ARG NODE_VERSION=\d+\.\d+\.\d+\n/,
      );
    },
  );

  it("dispatches Rails' root steps to a builder that answers them", async () => {
    const calls: string[] = [];
    TopLevel.AppBuilder = class extends AppBuilder {
      async rakefile(): Promise<void> {
        calls.push("rakefile");
      }
      async versionControl(): Promise<void> {
        calls.push("versionControl");
      }
    };
    try {
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true },
        { destinationRoot: tmpDir },
      ).invokeAll();
    } finally {
      delete TopLevel.AppBuilder;
    }
    expect(calls).toEqual(["rakefile", "versionControl"]);
  });

  it("app update keeps the decimal point of a whole-valued Float config target version", async () => {
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true },
      { destinationRoot: tmpDir },
    ).invokeAll();
    const appRoot = File.join(tmpDir, "my-app");
    const config = File.join(appRoot, "config/application.ts");
    const content = await File.readAsync(config);
    await File.writeAsync(
      config,
      content.replace(
        new RegExp(`config\\.loadDefaults\\(${rbObjAsString(toF(RAILS_VERSION.STRING))}\\)`),
        "config.loadDefaults(8.0)",
      ),
    );

    await runAppUpdate.call(undefined as never, appRoot);

    expect(await File.readAsync(config)).toContain("this.config.loadDefaults(8.0)");
  });

  it("runs the unit project in the test script unless system tests are skipped", async () => {
    const testScript = async (name: string, options: object) => {
      await new AppGenerator(
        [name],
        { skipInstall: true, ...options },
        { destinationRoot: tmpDir },
      ).invokeAll();
      return (
        JSON.parse(await File.readAsync(File.join(tmpDir, name, "package.json"))) as {
          scripts: Record<string, string>;
        }
      ).scripts.test;
    };
    expect(await testScript("with-system", {})).toBe("vitest run --project unit");
    expect(await testScript("without-system", { skipSystemTest: true })).toBe("vitest run");
  });
});
