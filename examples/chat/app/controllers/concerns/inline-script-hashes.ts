import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController, ContentSecurityPolicy } from "@blazetrails/actionpack";
import { File } from "@blazetrails/ruby-compat";
import { ViteAssets } from "@blazetrails/vite-assets";

type Host = Omit<ActionController.Base, "helpers" | "config"> & {
  config(): { relativeUrlRoot?: string };
  helpers(): { pathToAsset(source: string): string };
  scriptLocations(...entryPoints: string[]): Promise<string[]>;
  serviceWorkerPath(options: { format: string }): string;
};

/**
 * Allows the scripts Vite built for the entry point and nothing else. Not the whole origin,
 * because uploads are served from this origin too. The layout emits no inline script, so there
 * is none to allow by hash.
 */
export const InlineScriptHashes = defineModule(
  {
    ENTRY_POINT: "application",

    [included](base: typeof ActionController.Base): void {
      base.contentSecurityPolicy(
        true,
        {
          if: (controller: unknown) => (controller as Host).request.contentSecurityPolicy != null,
        },
        async function (this: unknown, policy: ContentSecurityPolicy) {
          const host = this as Host;
          const sources = policy.directives["script-src"] as string[] | undefined;
          if (sources != null) {
            policy.directives["script-src"] = [
              ...new Set([
                ...sources.filter((source) => source !== "'self'"),
                ...(await host.scriptLocations(InlineScriptHashes.ENTRY_POINT)),
              ]),
            ];
            policy.workerSrc(
              `${host.request.hostWithPort()}${host.serviceWorkerPath({ format: "js" })}`,
            );
          }
        },
      );
    },
  },
  undefined,
  {
    // Vite's paths go through the asset helpers the layout uses, so they carry any relative root
    // and asset host. Each is allowed up to its output directory, the last one in its path, since
    // an asset host's own path may contain one too; a URL outside it is allowed exactly.
    //
    // This origin's own sources leave out the scheme, so they match the page's scheme even behind
    // a proxy that terminates TLS without saying so.
    async scriptLocations(this: Host, ...entryPoints: string[]): Promise<string[]> {
      const { baseUrl } = this.request;
      const vite = ViteAssets.instance();
      const assets = File.join(
        this.config().relativeUrlRoot ?? "",
        `/${vite.config().publicOutputDir}`,
        "",
      );
      const { scripts, imports } = await vite
        .manifest()
        .resolveEntries(entryPoints, { type: "javascript" });

      return [
        ...new Set(
          [...scripts, ...imports].map((source) => {
            const url = new URL(this.helpers().pathToAsset(source), baseUrl);
            const origin = url.origin === baseUrl ? this.request.hostWithPort() : url.origin;
            const index = url.pathname.lastIndexOf(assets);
            const directory = index === -1 ? null : url.pathname.slice(0, index + assets.length);
            return `${origin}${directory ?? url.pathname}`;
          }),
        ),
      ];
    },
  },
);
