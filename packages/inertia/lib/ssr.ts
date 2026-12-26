import { constDefined } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Trails } from "@blazetrails/trailties";

export async function viteDevServerUrl(): Promise<string | null> {
  try {
    if (constDefined(TopLevel, "ViteAssets")) {
      const viteAssets = constGet(TopLevel, "ViteAssets") as {
        instance(): { isDevServerRunning(): Promise<boolean> };
        config(): { protocol(): string; hostWithPort(): string };
      };
      if (await viteAssets.instance().isDevServerRunning()) {
        const config = viteAssets.config();
        return `${config.protocol()}://${config.hostWithPort()}`;
      }
    }

    const path = Trails.root()!.join("tmp/rails-vite.json");
    return (await path.isExist())
      ? ((JSON.parse(await path.read()) as { url?: string }).url ?? null)
      : null;
  } catch (error) {
    if (error instanceof Exception && !(error instanceof StandardError)) throw error;
    return null;
  }
}

export async function isViteDevServerRunning(): Promise<boolean> {
  return (await viteDevServerUrl()) != null;
}

export const SSR = { viteDevServerUrl, isViteDevServerRunning };
