import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { Request, Utils } from "@blazetrails/rack";
import { ASSET_PUBLIC_DIRECTORIES } from "@blazetrails/actionview";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { ViteAssets } from "@blazetrails/vite-assets";
import { ViteTrails } from "./vite-trails.js";

const LOAD_PATH = ".vite/manifest-load-path.json";
const SCRIPT = /\.[cm]?[jt]sx?$/;
const ENTRYPOINT = /\.(?:[jt]sx?|css|less|sass|scss|styl|stylus|pcss|postcss|sss)$/;

let digestedPaths: ReadonlyMap<string, string> = new Map();

/** @noRailsEquivalent PERMANENT */
export class Assets {
  /** @noRailsEquivalent PERMANENT */
  static paths: string[] = [];

  /** @internal */
  private readonly app: unknown;

  constructor(app: unknown) {
    this.app = app;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    if (request.isGet() || request.isHead()) {
      const source = Utils.cleanPathInfo(Utils.unescapePath(request.pathInfo));
      const directory = Object.values(ASSET_PUBLIC_DIRECTORIES).find((directory) =>
        source.startsWith(`${directory}/`),
      );
      const { root } = ViteAssets.config();
      const logicalPath = source.slice((directory ?? "").length + 1);
      for (const base of Assets.paths) {
        for (const dir of (await Dir.globAsync("*", 0, { base })).sort()) {
          const file = File.join(base, dir, logicalPath);
          if (!(await File.isFileAsync(file))) continue;
          const viteAssets = ViteAssets.instance();
          const isBuilt = ENTRYPOINT.test(file) && !(await viteAssets.isDevServerRunning());
          const path = new Pathname(isBuilt ? await File.realpathAsync(file) : file);
          const { scripts, stylesheets } = await viteAssets
            .manifest()
            .resolveEntries([`/${path.relativePathFrom(root)}`]);
          const location = (!SCRIPT.test(source) && stylesheets[0]) || scripts[0];
          return [302, { location, "cache-control": "no-store" }, []];
        }
      }
    }
    return rbProcCall(this.app, env) as Promise<RackResponse>;
  }

  static async loadDigestedPaths(): Promise<void> {
    const manifest = await ViteAssets.instance().manifest().refresh();
    const path = ViteAssets.config().buildOutputDir().join(LOAD_PATH).toString();
    const loadPath = (await File.isExistAsync(path))
      ? (JSON.parse(await File.readAsync(path)) as Record<string, string>)
      : {};
    digestedPaths = new Map(
      Object.entries(loadPath)
        .filter(([, name]) => Object.hasOwn(manifest, name))
        .map(([logicalPath, name]) => {
          const { file, css } = manifest[name];
          return [logicalPath, (!SCRIPT.test(name) && css?.[0]) || file];
        }),
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export const AssetHelper = {
  computeAssetPath(this: object, source: string, options: Record<string, unknown> = {}): string {
    return (
      digestedPaths.get(source) ??
      (rbCallSuper(this, AssetHelper.computeAssetPath, source, options) as string)
    );
  },
};

ViteTrails.Assets = Assets;
ViteTrails.AssetHelper = AssetHelper;
