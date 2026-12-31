import { spawnSync } from "node:child_process";
import { Base } from "@blazetrails/actionview";
import { MockRequest } from "@blazetrails/rack";
import { File, FileUtils, Pathname, setEnv } from "@blazetrails/ruby-compat";
import { include } from "@blazetrails/ruby-compat/include";
import { ViteAssets } from "@blazetrails/vite-assets";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AssetHelper, Assets } from "../lib/assets.js";
import "../lib/config.js";
import { Engine } from "../lib/engine.js";

setEnv("VITE_RUBY_SKIP_COMPATIBILITY_CHECK", "true");

const vite = new URL("../node_modules/.bin/vite", import.meta.url).pathname;
const template = new URL("../templates/config/trails-vite.json", import.meta.url).pathname;

const FILES = {
  "vite.config.mjs": `import { fileURLToPath } from "node:url";
import RubyPlugin from "vite-plugin-ruby";
import { trailsPlugin } from "${new URL("../../vite-plugin-trails/dist/index.js", import.meta.url)}";
const application = fileURLToPath(new URL("app/assets/stylesheets/application.css", import.meta.url));
export default {
  plugins: [RubyPlugin(), trailsPlugin()],
  build: { rollupOptions: { input: { application } } },
};
`,
  "app/javascript/entrypoints/application.js": "export const hello = 1;\n",
  "app/assets/stylesheets/application.css": "body { color: rebeccapurple; }\n",
  "app/assets/images/mark.svg": `<svg xmlns="http://www.w3.org/2000/svg"/>\n`,
  "app/assets/images/.keep": "",
};

const ENGINE_FILES = {
  "stylesheets/application.css": ".shadowed { color: red; }\n",
  "stylesheets/bukkits/application.css": ".bukkits { color: red; }\n",
  "audio/bukkits/ping.txt": "ping\n",
  "images/bukkits/mark.svg": `<svg xmlns="http://www.w3.org/2000/svg" id="bukkits"/>\n`,
};

class View extends Base {}
include(View, AssetHelper);

let root: Pathname;
let engineAssets: Pathname;
let mainApp: string;

beforeAll(async () => {
  root = new Pathname(new URL("../tmp/", import.meta.url).pathname).join(crypto.randomUUID());
  const config = (await File.readAsync(template)).replace("app/frontend", "app/javascript");
  for (const [path, content] of Object.entries({ ...FILES, "config/vite.json": config })) {
    await FileUtils.mkdirPAsync(File.dirname(root.join(path).toString()));
    await File.writeAsync(root.join(path).toString(), content);
  }
  engineAssets = new Pathname(`${root}-engine/app/assets`);
  for (const [path, content] of Object.entries(ENGINE_FILES)) {
    await FileUtils.mkdirPAsync(File.dirname(engineAssets.join(path).toString()));
    await File.writeAsync(engineAssets.join(path).toString(), content);
  }
  mainApp = root.join("app/assets").toString();
  Assets.paths = [mainApp, engineAssets.toString()];
});

afterAll(async () => {
  Assets.paths = [];
  await FileUtils.rmRfAsync(root.toString());
  await FileUtils.rmRfAsync(`${root}-engine`);
});

const viteAssetsIn = async (mode: string) => {
  const viteAssets = ViteAssets.reloadWith({ root: root.toString(), mode, viteBinPath: vite });
  await viteAssets.prewarmConfig();
  viteAssets.env()["TRAILS_ENGINE_ASSETS"] = JSON.stringify({ paths: Assets.paths });
  return viteAssets;
};
const view = () =>
  Object.create(View.prototype) as {
    pathToStylesheet(source: string): string;
    pathToImage(source: string): string;
    pathToAudio(source: string): string;
  };

const buildAssets = async () => {
  await viteAssetsIn("production");
  const build = spawnSync(vite, ["build", "--config", "vite.config.mjs"], {
    cwd: root.toString(),
    encoding: "utf8",
    env: {
      ...process.env,
      RAILS_ENV: "production",
      NODE_ENV: "production",
      TRAILS_ENGINE_ASSETS: JSON.stringify({ paths: Assets.paths }),
    },
  });
  expect(build.status, build.stderr).toBe(0);
  await Assets.loadDigestedPaths();
};
const read = (path: string) => File.readAsync(root.join(`public${path}`).toString());

describe("ViteTrails::Assets", () => {
  it("renders the digested path of a file in app/assets once the assets are built", async () => {
    await buildAssets();

    const stylesheet = view().pathToStylesheet("application");
    const image = view().pathToImage("mark.svg");
    expect(stylesheet).toMatch(/^\/vite\/assets\/application-[\w-]+\.css$/);
    expect(image).toMatch(/^\/vite\/assets\/mark-[\w-]+\.svg$/);
    expect(await File.readAsync(root.join(`public${stylesheet}`).toString())).toContain("body");
    expect(await File.readAsync(root.join(`public${image}`).toString())).toContain("<svg");

    expect(await read(view().pathToStylesheet("bukkits/application"))).toContain(".bukkits");
    expect(await read(view().pathToImage("bukkits/mark.svg"))).toContain('id="bukkits"');
    const audio = view().pathToAudio("bukkits/ping.txt");
    expect(audio).toMatch(/^\/vite\/assets\/ping-[\w-]+\.txt$/);
    expect(await read(audio)).toBe("ping\n");
    expect(await read(stylesheet)).not.toContain(".shadowed");

    expect(view().pathToImage("missing.svg")).toBe("/images/missing.svg");
    expect(view().pathToImage("/mark.svg")).toBe("/mark.svg");
  }, 60_000);

  it("redirects the undigested path of a file in app/assets to Vite in development", async () => {
    await viteAssetsIn("development");
    const app = () => [404, {}, ["passed through"]];
    const request = (path: string) => new Assets(app).call(MockRequest.envFor(path));

    for (const [path, output] of [
      ["/stylesheets/application.css", /^\/vite-dev\/assets\/application-[\w-]+\.css$/],
      ["/images/mark.svg", /^\/vite-dev\/assets\/mark-[\w-]+\.svg$/],
      ["/stylesheets/bukkits/application.css", /^\/vite-dev\/assets\/application-[\w-]+\.css$/],
      ["/images/bukkits/mark.svg", /^\/vite-dev\/assets\/mark-[\w-]+\.svg$/],
    ] as const) {
      const [status, headers] = await request(path);
      expect(status).toBe(302);
      const { location } = headers as Record<string, string>;
      expect(location).toMatch(output);
      expect(File.isExist(root.join(`public${location}`).toString())).toBe(true);
    }
    const isRunning = vi.spyOn(ViteAssets.instance(), "isDevServerRunning").mockResolvedValue(true);
    const [, headers] = await request("/stylesheets/bukkits/application.css");
    const { location } = headers as Record<string, string>;
    expect(new URL(location, "http://localhost").pathname).toBe(
      `/vite-dev/@fs${engineAssets}/stylesheets/bukkits/application.css`,
    );
    isRunning.mockRestore();
    for (const path of ["/images/missing.svg", "/images", "/../config/vite.json", "/"])
      expect((await request(path))[0]).toBe(404);
  }, 60_000);

  it("serves an engine's file over the application's where railtiesOrder puts the engine first", async () => {
    Assets.paths = [engineAssets.toString(), mainApp];
    try {
      await buildAssets();
      expect(await read(view().pathToStylesheet("application"))).toContain(".shadowed");
      expect(await read(view().pathToImage("mark.svg"))).toContain("<svg");

      await File.writeAsync(root.join("config/application.js").toString(), "// railtiesOrder\n");
      await viteAssetsIn("development");
      const [, headers] = await new Assets(() => [404, {}, []]).call(
        MockRequest.envFor("/stylesheets/application.css"),
      );
      expect(await read((headers as Record<string, string>).location)).toContain(".shadowed");
    } finally {
      Assets.paths = [mainApp, engineAssets.toString()];
    }
  }, 60_000);

  it("serves an engine whose assets are in another directory once the application is compiled", async () => {
    const moved = `${root}-engine/frontend`;
    await FileUtils.mkdirPAsync(`${moved}/stylesheets/moved`);
    await File.writeAsync(`${moved}/stylesheets/moved/application.css`, ".moved { color: red; }\n");
    Assets.paths = [mainApp, moved];
    try {
      await buildAssets();
      Assets.paths = [];
      await Assets.loadDigestedPaths();
      const stylesheet = view().pathToStylesheet("moved/application");
      expect(stylesheet).toMatch(/^\/vite\/assets\/application-[\w-]+\.css$/);
      expect(await read(stylesheet)).toContain(".moved");
    } finally {
      Assets.paths = [mainApp, engineAssets.toString()];
    }
  }, 60_000);

  it.each([
    ["the application", "icons", "images", true],
    ["the application", "images", "icons", true],
    ["the engine", "icons", "images", false],
    ["the engine", "images", "icons", false],
  ])(
    "serves the file of %s, in %s, over the same name in %s",
    async (_first, own, other, isMainAppFirst) => {
      const [first, last] = isMainAppFirst
        ? [mainApp, engineAssets.toString()]
        : [engineAssets.toString(), mainApp];
      const name = `${own}-${isMainAppFirst}.svg`;
      const files = [
        [`${first}/${own}/${name}`, "first"],
        [`${last}/${other}/${name}`, "last"],
      ];
      for (const [file, id] of files) {
        await FileUtils.mkdirPAsync(File.dirname(file));
        await File.writeAsync(file, `<svg xmlns="http://www.w3.org/2000/svg" id="${id}"/>\n`);
      }
      Assets.paths = [first, last];
      try {
        await buildAssets();
        expect(await read(view().pathToImage(name))).toContain('id="first"');

        await viteAssetsIn("development");
        const [, headers] = await new Assets(() => [404, {}, []]).call(
          MockRequest.envFor(`/images/${name}`),
        );
        expect(await read((headers as Record<string, string>).location)).toContain('id="first"');
      } finally {
        Assets.paths = [mainApp, engineAssets.toString()];
        for (const [file] of files) await FileUtils.rmRfAsync(file);
      }
    },
    60_000,
  );

  it("serves the application's file in a directory vite.json does not list, with and without the dev server", async () => {
    const [own, other] = [`${mainApp}/audio/both.txt`, engineAssets.join("audio/both.txt")];
    await FileUtils.mkdirPAsync(File.dirname(own));
    await File.writeAsync(own, "application\n");
    await File.writeAsync(other.toString(), "engine\n");
    const call = async () => {
      const [, headers] = await new Assets(() => [404, {}, []]).call(
        MockRequest.envFor("/audios/both.txt"),
      );
      return (headers as Record<string, string>).location;
    };
    await buildAssets();
    expect(await read(view().pathToAudio("both.txt"))).toBe("application\n");
    await viteAssetsIn("development");
    expect(await read(await call())).toBe("application\n");
    vi.spyOn(ViteAssets.instance(), "isDevServerRunning").mockResolvedValue(true);
    expect(new URL(await call(), "http://localhost").pathname).toBe(`/vite-dev/@fs${own}`);
    vi.restoreAllMocks();
  }, 60_000);

  it("keeps an entrypoint of the application that has the directory and name of an asset", async () => {
    const own = ["stylesheets", "builds"].map(
      (dir) => `app/javascript/assets/${dir}/theme-${dir}.css`,
    );
    const files = {
      [root.join(own[0]).toString()]: ".entrypoint { color: red; }\n",
      [root.join(own[1]).toString()]: ".entrypoint { color: blue; }\n",
      [engineAssets.join("stylesheets/theme-stylesheets.css").toString()]:
        ".asset { color: red; }\n",
      [`${mainApp}/builds/theme-builds.css`]: ".asset { color: blue; }\n",
    };
    for (const [file, content] of Object.entries(files)) {
      await FileUtils.mkdirPAsync(File.dirname(file));
      await File.writeAsync(file, content);
    }
    try {
      await buildAssets();
      for (const path of own) {
        const { stylesheets, scripts } = await ViteAssets.instance()
          .manifest()
          .resolveEntries([`/${path}`]);
        expect(await read(stylesheets[0] ?? scripts[0])).toContain(".entrypoint");
        const name = File.basename(path);
        expect(await read(view().pathToStylesheet(name))).toContain(".asset");
      }
      for (const name of ["manifest", "manifest-assets", "manifest-load-path"])
        expect(await read(`/vite/.vite/${name}.json`)).not.toContain(root.toString());
    } finally {
      for (const file of Object.keys(files)) await FileUtils.rmRfAsync(file);
    }
  }, 60_000);

  describe("the application's own app/assets paths", () => {
    const serve = async (path: string) => {
      const [, headers] = await new Assets(() => [404, {}, []]).call(MockRequest.envFor(path));
      return read((headers as Record<string, string>).location);
    };
    const withPaths = async (paths: string[], block: () => Promise<void>) => {
      const { Application } = await import("@blazetrails/trailties");
      await import("@blazetrails/trailties/trailties/action-controller");
      const app = class extends Application {
        static {
          Application.register(this);
          this.config.setRoot(root.toString());
          this.config.paths().set("app/assets", paths);
        }
      };
      await viteAssetsIn("production");
      try {
        await (Engine.instance() as Engine).initializers
          .find(({ name }) => name === "vite_trails.engine_assets")!
          .run(app.instance());
        await block();
      } finally {
        Assets.paths = [mainApp, engineAssets.toString()];
        await FileUtils.rmRfAsync(root.join("frontend").toString());
      }
    };
    const write = async (path: string, content: string) => {
      await FileUtils.mkdirPAsync(File.dirname(root.join(path).toString()));
      await File.writeAsync(root.join(path).toString(), content);
    };

    it("serves a file of the directory the application moves them to", async () => {
      await write("frontend/stylesheets/own.css", ".own { color: red; }\n");
      await withPaths(["frontend/"], async () => {
        expect(Assets.paths).toContain(root.join("frontend").toString());
        await buildAssets();
        const stylesheet = view().pathToStylesheet("own");
        expect(stylesheet).toMatch(/^\/vite\/assets\/own-[\w-]+\.css$/);
        expect(await read(stylesheet)).toContain(".own");
        expect(view().pathToImage("mark.svg")).toBe("/images/mark.svg");

        await viteAssetsIn("development");
        expect(await serve("/stylesheets/own.css")).toContain(".own");
      });
    }, 60_000);

    it("serves the files of a second directory, the first one winning for the same name", async () => {
      const svg = (id: string) => `<svg xmlns="http://www.w3.org/2000/svg" id="${id}"/>\n`;
      await write("frontend/images/mark.svg", svg("second"));
      await write("frontend/images/second.svg", svg("second"));
      await withPaths(["app/assets", "frontend"], async () => {
        await buildAssets();
        expect(await read(view().pathToImage("second.svg"))).toContain('id="second"');
        expect(await read(view().pathToImage("mark.svg"))).not.toContain('id="second"');

        await viteAssetsIn("development");
        expect(await serve("/images/second.svg")).toContain('id="second"');
        expect(await serve("/images/mark.svg")).not.toContain('id="second"');
      });
    }, 60_000);
  });

  it("rebuilds once a file behind a symlink inside a linked directory is edited", async () => {
    const [outer, inner] = [`${root}-engine/outer`, `${root}-engine/inner`];
    await FileUtils.mkdirPAsync(outer);
    await FileUtils.mkdirPAsync(`${inner}/deep`);
    await File.writeAsync(`${inner}/deep/z.css`, ".before { color: red; }\n");
    await FileUtils.lnSAsync(inner, `${outer}/inner`);
    await FileUtils.lnSAsync(outer, `${mainApp}/outer`);
    const serve = async () => {
      await viteAssetsIn("development");
      const [, headers] = await new Assets(() => [404, {}, []]).call(
        MockRequest.envFor("/stylesheets/inner/deep/z.css"),
      );
      return read((headers as Record<string, string>).location);
    };
    try {
      expect(await serve()).toContain(".before");
      await File.writeAsync(`${inner}/deep/z.css`, ".after { color: red; }\n");
      expect(await serve()).toContain(".after");
    } finally {
      await FileUtils.rmRfAsync(`${mainApp}/outer`);
    }
  }, 60_000);

  it("stops at a symlink back to a directory above it", async () => {
    const links = [`${mainApp}/images/back`, `${mainApp}/images/again`];
    for (const link of links) await FileUtils.lnSAsync(`${mainApp}/images`, link);
    try {
      await buildAssets();
      expect(await read(view().pathToImage("mark.svg"))).toContain("<svg");
      expect(view().pathToImage("back/mark.svg")).toBe("/images/back/mark.svg");
      const builder = (await viteAssetsIn("development")).builder();
      expect(await builder.watchedFilesDigest()).toMatch(/^[0-9a-f]{40}$/);
    } finally {
      for (const link of links) await FileUtils.rmRfAsync(link);
    }
  }, 60_000);

  it("counts each file under a load path once in the digest", async () => {
    const files = ["images/i/p/q/f.svg", "images/[a]{b,c}*?.svg", "images/a\\b.svg"].map(
      (path) => `${mainApp}/${path}`,
    );
    for (const file of files) {
      await FileUtils.mkdirPAsync(File.dirname(file));
      await File.writeAsync(file, `<svg xmlns="http://www.w3.org/2000/svg"/>\n`);
    }
    try {
      const builder = (await viteAssetsIn("development")).builder();
      const digested = vi.spyOn(
        builder as unknown as { fileDigest(file: string): Promise<string | null> },
        "fileDigest",
      );
      await builder.watchedFilesDigest();
      const counted = digested.mock.calls.map(([file]) => File.expandPath(file));
      const engineFile = engineAssets.join("audio/bukkits/ping.txt").toString();
      for (const file of [...files, `${mainApp}/images/mark.svg`, engineFile])
        expect(counted.filter((path) => path === file)).toEqual([file]);
    } finally {
      vi.restoreAllMocks();
      for (const file of files) await FileUtils.rmRfAsync(file);
    }
  });

  it("serves stylesheets and images reached through a symlink", async () => {
    const shared = `${root}-engine/shared`;
    const links = [
      `${mainApp}/stylesheets/linked.css`,
      `${mainApp}/images/linked.svg`,
      `${mainApp}/images/linked`,
      `${mainApp}/themes`,
    ];
    await FileUtils.mkdirPAsync(`${shared}/deep`);
    await File.writeAsync(`${shared}/deep/y.css`, ".deep { color: red; }\n");
    await File.writeAsync(`${shared}/x.css`, ".linked { color: red; }\n");
    await File.writeAsync(`${shared}/x.svg`, `<svg xmlns="http://www.w3.org/2000/svg" id="x"/>\n`);
    await FileUtils.lnSAsync(`${shared}/x.css`, links[0]);
    await FileUtils.lnSAsync(`${shared}/x.svg`, links[1]);
    for (const link of links.slice(2)) await FileUtils.lnSAsync(shared, link);
    try {
      await buildAssets();
      expect(await read(view().pathToStylesheet("linked"))).toContain(".linked");
      expect(await read(view().pathToImage("linked.svg"))).toContain('id="x"');
      expect(await read(view().pathToImage("linked/x.svg"))).toContain('id="x"');
      expect(await read(view().pathToStylesheet("deep/y"))).toContain(".deep");

      await viteAssetsIn("development");
      for (const [path, content] of [
        ["/stylesheets/linked.css", ".linked"],
        ["/images/linked.svg", 'id="x"'],
        ["/images/linked/x.svg", 'id="x"'],
        ["/stylesheets/deep/y.css", ".deep"],
      ]) {
        const [, headers] = await new Assets(() => [404, {}, []]).call(MockRequest.envFor(path));
        expect(await read((headers as Record<string, string>).location)).toContain(content);
      }

      await File.writeAsync(`${shared}/deep/y.css`, ".edited { color: red; }\n");
      await viteAssetsIn("development");
      const [, headers] = await new Assets(() => [404, {}, []]).call(
        MockRequest.envFor("/stylesheets/deep/y.css"),
      );
      expect(await read((headers as Record<string, string>).location)).toContain(".edited");
    } finally {
      for (const link of links) await FileUtils.rmRfAsync(link);
    }
  }, 60_000);

  it("digests an .html file of the application, which vite-plugin-ruby cannot build", async () => {
    const page = "<p>own</p>\n";
    await File.writeAsync(`${mainApp}/images/own.html`, page);
    try {
      await buildAssets();
      const path = view().pathToImage("own.html");
      expect(path).toMatch(/^\/vite\/assets\/own-[\w-]+\.html$/);
      expect(await read(path)).toBe(page);
    } finally {
      await FileUtils.rmRfAsync(`${mainApp}/images/own.html`);
    }
  }, 60_000);

  it("digests an .html file of an engine as any other asset", async () => {
    const page = "<p>bukkits</p>\n";
    await FileUtils.mkdirPAsync(engineAssets.join("pages/bukkits").toString());
    await File.writeAsync(engineAssets.join("pages/bukkits/help.html").toString(), page);
    await buildAssets();
    const path = view().pathToImage("bukkits/help.html");
    expect(path).toMatch(/^\/vite\/assets\/help-[\w-]+\.html$/);
    expect(await read(path)).toBe(page);

    await viteAssetsIn("development");
    const [, headers] = await new Assets(() => [404, {}, []]).call(
      MockRequest.envFor("/images/bukkits/help.html"),
    );
    expect(await read((headers as Record<string, string>).location)).toBe(page);
  }, 60_000);

  it("digests the application's own assets in a build that does not know the engines", async () => {
    const build = spawnSync(vite, ["build", "--config", "vite.config.mjs"], {
      cwd: root.toString(),
      encoding: "utf8",
      env: { ...process.env, RAILS_ENV: "production", NODE_ENV: "production" },
    });
    expect(build.status, build.stderr).toBe(0);
    await viteAssetsIn("production");
    await Assets.loadDigestedPaths();
    expect(await read(view().pathToStylesheet("application"))).toContain("body");
    expect(await read(view().pathToImage("mark.svg"))).toContain("<svg");
    expect(view().pathToImage("bukkits/mark.svg")).toBe("/images/bukkits/mark.svg");
  }, 60_000);
});
