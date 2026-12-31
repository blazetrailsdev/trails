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
      const names = (await Assets.filesFor(source.slice((directory ?? "").length + 1))).map(
        (file) => `/${new Pathname(file).relativePathFrom(root)}`,
      );
      const manifest = ViteAssets.instance().manifest();
      for (const name of names) {
        const entry = await manifest["lookup"](name);
        if (entry === null) continue;
        const location = (!SCRIPT.test(source) && entry.css?.[0]) || entry.file;
        return [302, { location, "cache-control": "no-store" }, []];
      }
      if (names.length > 0) await manifest["missingEntryError"](names[0]);
    }
    return rbProcCall(this.app, env) as Promise<RackResponse>;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private static async filesFor(logicalPath: string): Promise<string[]> {
    const files: string[] = [];
    for (const base of Assets.paths) {
      for (const directory of (await Dir.globAsync("*", 0, { base })).sort()) {
        const file = File.join(base, directory, logicalPath);
        if (await File.isFileAsync(file)) files.push(file);
      }
    }
    return files;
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
