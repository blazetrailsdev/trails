import { readFile } from "node:fs/promises";
import { transform } from "esbuild";
import { Miniflare } from "miniflare";

/** The signaling Worker on a local workerd, for the tests and the playground smoke. */
export async function localSignaling(
  ttl = 5 * 60_000,
  vars: Record<string, string> = {},
): Promise<Miniflare> {
  const source = await readFile(new URL("./worker.ts", import.meta.url), "utf8");
  const { code } = await transform(source, { loader: "ts" });
  return new Miniflare({
    workers: [
      {
        config: {
          name: "signaling",
          compatibilityDate: "2026-11-01",
          manifest: {
            mainModule: "worker.js",
            modules: { "worker.js": { type: "esm", contents: code } },
          },
          env: {
            SHARES: { type: "durable-object", worker: "signaling", exportName: "Share" },
            ...Object.fromEntries(
              Object.entries({ SHARE_TTL_MS: String(ttl), ...vars }).map(([name, value]) => [
                name,
                { type: "text" as const, value },
              ]),
            ),
          },
          exports: { Share: { type: "durable-object", storage: "sqlite" } },
        },
      },
    ],
  });
}
