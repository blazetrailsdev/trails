import { defineModule, included } from "@blazetrails/activesupport";
import type { ActionController, ContentSecurityPolicy } from "@blazetrails/actionpack";

type Host = Omit<ActionController.Base, "helpers"> & {
  helpers(): { javascriptPath(source: string): string };
  scriptOrigins(...entryPoints: string[]): string[];
  serviceWorkerPath(options: { format: string }): string;
};

export const InlineScriptHashes = defineModule(
  {
    ENTRY_POINT: "application",

    [included](base: typeof ActionController.Base): void {
      base.contentSecurityPolicy(
        true,
        {
          if: (controller: unknown) => (controller as Host).request.contentSecurityPolicy != null,
        },
        function (this: unknown, policy: ContentSecurityPolicy) {
          const sources = policy.directives["script-src"] as string[] | undefined;
          if (sources != null) {
            policy.directives["script-src"] = [
              ...new Set([
                ...sources,
                ...(this as Host).scriptOrigins(InlineScriptHashes.ENTRY_POINT),
              ]),
            ];
            policy.workerSrc(
              `${(this as Host).request.hostWithPort()}${(this as Host).serviceWorkerPath({ format: "js" })}`,
            );
          }
        },
      );
    },
  },
  undefined,
  {
    scriptOrigins(this: Host, ...entryPoints: string[]): string[] {
      const baseUrl = this.request.baseUrl;
      const origins = entryPoints
        .map((source) => new URL(this.helpers().javascriptPath(source), baseUrl).origin)
        .filter((origin) => origin !== baseUrl);
      return [...new Set(origins)];
    },
  },
);
