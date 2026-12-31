import { spawnSync } from "node:child_process";
import { Base } from "@blazetrails/actionview";
import { MockRequest } from "@blazetrails/rack";
import { File, FileUtils, Pathname, setEnv } from "@blazetrails/ruby-compat";
import { include } from "@blazetrails/ruby-compat/include";
import { ViteAssets } from "@blazetrails/vite-assets";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AssetHelper, Assets } from "../lib/assets.js";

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
  Assets.enginePaths = [engineAssets.toString()];
});

afterAll(async () => {
  Assets.enginePaths = [];
  await FileUtils.rmRfAsync(root.toString());
  await FileUtils.rmRfAsync(`${root}-engine`);
});

const viteAssetsIn = async (mode: string) => {
  const viteAssets = ViteAssets.reloadWith({ root: root.toString(), mode, viteBinPath: vite });
  await viteAssets.prewarmConfig();
  viteAssets.env()["TRAILS_ENGINE_ASSETS"] = JSON.stringify(Assets.enginePaths);
  return viteAssets;
};
const view = () =>
  Object.create(View.prototype) as {
    pathToStylesheet(source: string): string;
    pathToImage(source: string): string;
    pathToAudio(source: string): string;
  };

describe("ViteTrails::Assets", () => {
  it("renders the digested path of a file in app/assets once the assets are built", async () => {
    await viteAssetsIn("production");
    const build = spawnSync(vite, ["build", "--config", "vite.config.mjs"], {
      cwd: root.toString(),
      encoding: "utf8",
      env: {
        ...process.env,
        RAILS_ENV: "production",
        NODE_ENV: "production",
        TRAILS_ENGINE_ASSETS: JSON.stringify(Assets.enginePaths),
      },
    });
    expect(build.status, build.stderr).toBe(0);
    await Assets.loadDigestedPaths();

    const stylesheet = view().pathToStylesheet("application");
    const image = view().pathToImage("mark.svg");
    expect(stylesheet).toMatch(/^\/vite\/assets\/application-[\w-]+\.css$/);
    expect(image).toMatch(/^\/vite\/assets\/mark-[\w-]+\.svg$/);
    expect(await File.readAsync(root.join(`public${stylesheet}`).toString())).toContain("body");
    expect(await File.readAsync(root.join(`public${image}`).toString())).toContain("<svg");

    const read = (path: string) => File.readAsync(root.join(`public${path}`).toString());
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
    vi.spyOn(ViteAssets.instance(), "isDevServerRunning").mockResolvedValue(true);
    const [, headers] = await request("/stylesheets/bukkits/application.css");
    const { location } = headers as Record<string, string>;
    expect(new URL(location, "http://localhost").pathname).toBe(
      `/vite-dev/@fs${engineAssets}/stylesheets/bukkits/application.css`,
    );
    for (const path of ["/images/missing.svg", "/images", "/../config/vite.json", "/"])
      expect((await request(path))[0]).toBe(404);
  }, 60_000);
});
