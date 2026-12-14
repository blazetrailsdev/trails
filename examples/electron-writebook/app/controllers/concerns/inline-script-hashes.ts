import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController, ContentSecurityPolicy } from "@blazetrails/actionpack";
import { ViteAssets } from "@blazetrails/vite-assets";

type Host = Omit<ActionController.Base, "helpers"> & {
  helpers(): { javascriptPath(source: string): string };
  scriptOrigins(...entryPoints: string[]): Promise<string[]>;
};

// Writebook allows the importmap helper's two inline scripts by hash and the
// origins its URLs point to. This app serves its JavaScript through Vite's
// `viteJavascriptTag`, which emits no inline script, so only the origins are
// added: a configured asset host, however it's written (with or without a
// scheme, protocol-relative, a %d set, or a proc).
export const InlineScriptHashes = defineModule(
  {
    ENTRY_POINT: "application",

    [included](base: typeof ActionController.Base): void {
      // With the policy turned off there's nothing to add to, so leave the
      // request without one rather than starting an empty policy
      base.contentSecurityPolicy(
        true,
        {
          if: (controller: unknown) => (controller as Host).request.contentSecurityPolicy != null,
        },
        async function (this: unknown, policy: ContentSecurityPolicy) {
          const sources = policy.directives["script-src"] as string[] | undefined;
          if (sources != null) {
            policy.directives["script-src"] = [
              ...new Set([
                ...sources,
                ...(await (this as Host).scriptOrigins(InlineScriptHashes.ENTRY_POINT)),
              ]),
            ];
          }
        },
      );
    },
  },
  undefined,
  {
    async scriptOrigins(this: Host, ...entryPoints: string[]): Promise<string[]> {
      const { scripts, imports } = await ViteAssets.instance()
        .manifest()
        .resolveEntries(entryPoints, { type: "javascript" });
      const baseUrl = this.request.baseUrl;
      const origins = [...scripts, ...imports]
        .map((source) => new URL(this.helpers().javascriptPath(source), baseUrl).origin)
        .filter((origin) => origin !== baseUrl);
      return [...new Set(origins)];
    },
  },
);
