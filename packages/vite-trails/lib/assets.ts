import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { Request, Utils } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { ViteAssets } from "@blazetrails/vite-assets";
import { ViteTrails } from "./vite-trails.js";

const ASSETS_DIR = "app/assets";
const ASSET = /^.*\/app\/assets\/([^/]+\/.+)$/;
const SCRIPT = /\.[cm]?[jt]sx?$/;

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
      const { root } = ViteAssets.config();
      const file = Assets.paths
        .map((path) => new Pathname(`${path}${source}`))
        .find((path) => File.isFile(path.toString()));
      if (file !== undefined) {
        const { scripts, stylesheets } = await ViteAssets.instance()
          .manifest()
          .resolveEntries([`/${file.relativePathFrom(root)}`]);
        const location = (!SCRIPT.test(source) && stylesheets[0]) || scripts[0];
        return [302, { location, "cache-control": "no-store" }, []];
      }
    }
    return rbProcCall(this.app, env) as Promise<RackResponse>;
  }

  static async loadDigestedPaths(): Promise<void> {
    const config = ViteAssets.config();
    const assetsDir = `${config.root.join(ASSETS_DIR).toString()}/`;
    const paths = new Map<string, string>();
    const enginePaths = new Map<string, string>();
    for (const [name, { file, css }] of Object.entries(
      await ViteAssets.instance().manifest().refresh(),
    )) {
      const path = File.expandPath(name, config.viteRootDir().toString());
      const asset = ASSET.exec(path)?.[1];
      if (asset === undefined) continue;
      (path.startsWith(assetsDir) ? paths : enginePaths).set(
        asset,
        (!SCRIPT.test(name) && css?.[0]) || file,
      );
    }
    digestedPaths = new Map(
      [
        ...enginePaths,
        ...[...paths].map(([asset, file]) => [asset, enginePaths.get(asset) ?? file] as const),
      ].map(([asset, file]) => [asset.replace(/^[^/]+\//, ""), file]),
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
