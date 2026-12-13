import { File } from "@blazetrails/ruby-compat/file";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { resolveTsThenJs } from "@blazetrails/ruby-compat/load";
import type { ServerOptions } from "./commands/server.js";

/** @noRailsEquivalent PERMANENT */
const VITE_PLUGIN_TRAILS = "@blazetrails/vite-plugin-trails";

/** @noRailsEquivalent PERMANENT */
export interface ViteHandler {
  isServerMode(root: string): Promise<boolean>;
  load(path: string, options: ServerOptions): Promise<void>;
}

/** @noRailsEquivalent PERMANENT */
export async function viteHandler(root: string): Promise<ViteHandler | null> {
  const config = resolveTsThenJs(File.join(root, "vite.config.ts"));
  if (!(await File.isExistAsync(config))) return null;

  for (let dir = root; ; dir = File.dirname(dir)) {
    const gem = File.join(dir, "node_modules", VITE_PLUGIN_TRAILS);
    const manifest = File.join(gem, "package.json");
    if (await File.isExistAsync(manifest)) {
      const { exports } = JSON.parse(await File.readAsync(manifest)) as {
        exports: { ".": { default: string } };
      };
      const entry = File.join(gem, exports["."].default);
      const { DevServer } = (await import(getPath().pathToFileURL!(entry).href)) as {
        DevServer: ViteHandler;
      };
      return (await DevServer.isServerMode(root)) ? DevServer : null;
    }
    if (File.dirname(dir) === dir) return null;
  }
}
