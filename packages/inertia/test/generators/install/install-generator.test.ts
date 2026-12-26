import "../../test-helper.js";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env, getProcessAdapter, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallGenerator } from "../../../lib/generators/inertia/install/install-generator.js";

const FIXTURES = File.expandPath("../../fixtures/install-generator", import.meta.dirname);

type Framework = "react" | "vue" | "svelte";

describe("Inertia::Generators::InstallGenerator", () => {
  let destinationRoot: string;
  let path: string | undefined;

  beforeEach(() => {
    destinationRoot = Dir.mktmpdir();
    const bin = Dir.mktmpdir();
    File.write(
      File.join(bin, "yarn"),
      `#!${getProcessAdapter().execPath!()}
const { readFileSync, writeFileSync } = require("node:fs");
const [, , command, ...args] = process.argv;
if (command !== "add") process.exit(1);
const json = JSON.parse(readFileSync("package.json", "utf8"));
const key = args.includes("-D") ? "devDependencies" : "dependencies";
for (const arg of args.filter((arg) => !arg.startsWith("-"))) {
  const [, name, version] = /^(@?[^@]+)(?:@(.*))?$/.exec(arg);
  (json[key] ??= {})[name] = version ?? "latest";
}
writeFileSync("package.json", JSON.stringify(json, null, 2));
`,
    );
    File.chmod(0o755, File.join(bin, "yarn"));
    path = env["PATH"];
    setEnv("PATH", `${bin}:${path}`);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setEnv("PATH", path);
    FileUtils.rmRf(destinationRoot);
  });

  const generator = (args: string[]) =>
    capture("stdout", () => InstallGenerator.start(args, { destinationRoot }));

  const argsFor = (framework: Framework) => [`--framework=${framework}`, "--no-interactive", "-q"];

  function prepareApplication({ withVite = true } = {}) {
    FileUtils.cpR(Dir.glob(`${FIXTURES}/dummy/*`), destinationRoot);
    if (withVite) FileUtils.cpR(Dir.glob(`${FIXTURES}/with-vite/*`), destinationRoot);
  }

  const read = (name: string) => File.read(File.join(destinationRoot, name));
  const isExist = (name: string) => File.isExist(File.join(destinationRoot, name));

  function assertStructure(files: Record<string, string[]>) {
    for (const [name, contents] of Object.entries(files)) {
      const missing = contents.filter((content) => !read(name).includes(content));
      if (missing.length > 0) throw new Error(`${name} does not contain ${missing.join(", ")}`);
    }
  }

  function assertFrameworkStructure(
    framework: Framework,
    { args = argsFor(framework), ext = "js" }: { args?: string[]; ext?: string } = {},
  ) {
    it("installs the Inertia adapter", async () => {
      prepareApplication();
      await expect(generator(args)).resolves.not.toThrow();

      expectExamplePageFor(framework, { ext });
      expectInertiaPreparedFor(framework, { ext });
      expectPackagesFor(framework, { ext });
    });
  }

  function assertFrameworkJsAndTsStructures(framework: Framework) {
    assertFrameworkStructure(framework);

    describe("with --typescript", () => {
      assertFrameworkStructure(framework, {
        args: [...argsFor(framework), "--typescript"],
        ext: "ts",
      });
    });
  }

  describe("without vite", () => {
    it("exits with an error", async () => {
      prepareApplication({ withVite: false });
      vi.spyOn(getProcessAdapter(), "exit").mockImplementation((code) => {
        throw new Error(`SystemExit ${code}`);
      });

      await expect(generator(argsFor("react"))).rejects.toThrow("SystemExit 1");
    });

    describe("with --vite", () => {
      // PERMANENT-SKIP: trails always has vite-trails; the generator does not install it
      it.skip("installs Vite", () => {});

      // PERMANENT-SKIP: trails always has vite-trails; the generator does not install it
      it.skip("creates the vite binstub", () => {});

      // PERMANENT-SKIP: trails always has vite-trails; the generator does not install it
      it.skip("renames application.js to application.ts if TypeScript flag is enabled", () => {});

      describe("with --typescript", () => {
        // PERMANENT-SKIP: trails always has vite-trails; the generator does not install it
        it.skip("renames application.js to application.ts if TypeScript flag is enabled", () => {});
      });
    });
  });

  describe("with --tailwind", () => {
    it("installs Tailwind with vite plugin", async () => {
      prepareApplication();
      await expect(generator([...argsFor("react"), "--tailwind"])).resolves.not.toThrow();
      assertStructure({
        "app/frontend/entrypoints/application.css": ["@import 'tailwindcss';"],
        "package.json": ['"tailwindcss":', '"@tailwindcss/vite":'],
        "vite.config.ts": ["tailwindcss(),"],
      });
    });
  });

  describe("with Action Cable", () => {
    const baseChannel = "app/channels/application-cable/channel.js";
    let actionCable: unknown;

    beforeEach(() => {
      prepareApplication();
      actionCable = TopLevel.ActionCable;
      if (actionCable == null) constSet(TopLevel, "ActionCable", {});
    });

    afterEach(() => {
      if (TopLevel.ActionCable !== undefined) rbModRemoveConst(TopLevel, "ActionCable");
      if (actionCable != null) constSet(TopLevel, "ActionCable", actionCable);
    });

    it("creates the channel live props subscribe to", async () => {
      await expect(generator(argsFor("react"))).resolves.not.toThrow();
      assertStructure({
        [baseChannel]: ["class Channel extends ActionCable.Channel.Base"],
        "app/channels/inertia-channel.js": [
          "class InertiaChannel extends Channel",
          "include(this, LiveChannel)",
        ],
      });
    });

    it("preserves an existing application channel and its callbacks", async () => {
      const existing = `import { ActionCable } from "@blazetrails/actioncable";

export class Channel extends ActionCable.Channel.Base {
  static {
    this.beforeSubscribe(":requireMembership");
  }
}
`;
      FileUtils.mkdirP(File.dirname(File.join(destinationRoot, baseChannel)));
      File.write(File.join(destinationRoot, baseChannel), existing);

      await generator(argsFor("react"));

      expect(read(baseChannel)).toBe(existing);
    });

    it("skips the channels when the app has no Action Cable", async () => {
      rbModRemoveConst(TopLevel, "ActionCable");

      await expect(generator(argsFor("react"))).resolves.not.toThrow();
      expect(isExist(baseChannel)).toBeFalsy();
      expect(isExist("app/channels/inertia-channel.js")).toBeFalsy();
    });
  });

  describe("with --framework=svelte", () => {
    assertFrameworkJsAndTsStructures("svelte");
  });

  describe("with --framework=vue", () => {
    assertFrameworkJsAndTsStructures("vue");
  });

  describe("with --framework=react", () => {
    assertFrameworkJsAndTsStructures("react");
  });

  function expectPackagesFor(framework: Framework, { ext }: { ext: string }) {
    const packageJson = read("package.json");
    const packages = {
      react: ["@inertiajs/react", "react", "react-dom", "@vitejs/plugin-react"],
      vue: ["@inertiajs/vue3", "vue", "@vitejs/plugin-vue"],
      svelte: ["@inertiajs/svelte", "svelte", "@sveltejs/vite-plugin-svelte"],
    }[framework];
    const packagesTs = {
      react: ["@types/react", "@types/react-dom", "typescript"],
      vue: ["typescript", "vue-tsc"],
      svelte: ["@tsconfig/svelte", "svelte-check", "typescript", "tslib"],
    }[framework];
    for (const name of [...packages, ...(ext === "ts" ? packagesTs : [])])
      expect(packageJson).toContain(`"${name}":`);
  }

  function expectInertiaPreparedFor(framework: Framework, { ext }: { ext: string }) {
    const viteConfig = read("vite.config.ts");
    const entrypoint = read(
      `app/frontend/entrypoints/inertia.${ext}${framework === "react" ? "x" : ""}`,
    );
    expect(entrypoint).toContain("serverHead: true");
    switch (framework) {
      case "react":
        expect(viteConfig).toContain("react()");
        expect(entrypoint).toContain("from '@inertiajs/react'");
        expect(entrypoint).toContain('title: (title) => title || "Dummy",');
        break;
      case "vue":
        expect(viteConfig).toContain("vue()");
        expect(entrypoint).toContain("from '@inertiajs/vue3'");
        expect(entrypoint).toContain('title: (title) => title || "Dummy",');
        break;
      case "svelte":
        expect(read("svelte.config.js")).toContain("preprocess: vitePreprocess()");
        expect(viteConfig).toContain("svelte()");
        expect(entrypoint).toContain("from '@inertiajs/svelte'");
        expect(entrypoint).toContain("createInertiaApp(");
        expect(entrypoint).not.toContain("title:");
        break;
    }

    const layout = read("app/views/layouts/application.html.tse");
    const tag = ext === "ts" ? "viteTypescriptTag" : "viteJavascriptTag";
    const name = framework === "react" ? `inertia.${ext}x` : "inertia";
    expect(layout).toContain(`<%= await ${tag}("${name}") %>`);
    expect(layout).toContain('<%= await viteJavascriptTag("application") %>');
    if (framework === "react") {
      expect(layout).toContain("<%= await viteReactRefreshTag() %>");
    } else {
      expect(layout).not.toContain("<%= await viteReactRefreshTag() %>");
    }
    expect(layout).toContain(
      '<%= inertiaMetaTags({ defaultTitle: contentFor("title") ?? "Dummy" }) %>',
    );
    expect(layout).not.toContain("<title>");

    const initializer = read(`config/initializers/inertia-rails.${ext}`);
    expect(initializer).toContain("config.version = digest");
    expect(initializer).toContain("config.serverHead = true");

    expect(read("bin/dev")).toContain("overmind start -f Procfile.dev");
    expect(isExist("bin/vite")).toBe(true);

    if (ext !== "ts") return;
    expect(read("app/frontend/types/vite-env.d.ts")).toContain(
      '/// <reference types="vite/client" />',
    );
    expect(read("app/frontend/types/globals.d.ts")).toContain("export interface InertiaConfig");
    expect(read("app/frontend/types/index.ts")).toContain("export type SharedProps");
    expect(read("tsconfig.node.json")).toContain('"include": ["vite.config.ts"]');
    switch (framework) {
      case "react":
        expect(read("tsconfig.json")).toContain('"path": "./tsconfig.app.json"');
        expect(read("tsconfig.app.json")).toContain('"include": ["app/frontend"]');
        break;
      case "vue":
        expect(read("tsconfig.json")).toContain('"path": "./tsconfig.app.json"');
        expect(read("tsconfig.app.json")).toContain(
          '"include": ["app/frontend/**/*.ts", "app/frontend/**/*.tsx", "app/frontend/**/*.vue"]',
        );
        break;
      case "svelte":
        expect(read("tsconfig.json")).toContain(
          '"include": ["app/frontend/**/*.ts", "app/frontend/**/*.js", "app/frontend/**/*.svelte"]',
        );
        break;
    }
  }

  function expectExamplePageFor(framework: Framework, { ext }: { ext: string }) {
    const assets = ["trails", "inertia", "vite_ruby", framework];
    for (const asset of assets) expect(isExist(`app/frontend/assets/${asset}.svg`)).toBe(true);

    const pages = "app/frontend/pages/inertia_example";
    switch (framework) {
      case "react":
        expect(isExist(`${pages}/index.${ext}x`)).toBe(true);
        expect(isExist(`${pages}/index.module.css`)).toBe(true);
        break;
      case "vue":
        expect(isExist(`${pages}/index.vue`)).toBe(true);
        break;
      case "svelte":
        expect(read(`${pages}/index.svelte`)).toContain(
          "let { trailsVersion, rackVersion, nodeVersion, inertiaVersion }" +
            (ext === "ts" ? ":" : " = $props()"),
        );
        break;
    }
  }
});
