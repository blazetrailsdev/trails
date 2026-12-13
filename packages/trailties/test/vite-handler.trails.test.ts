import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { viteHandler } from "../lib/vite-handler.js";

describe("viteHandler", () => {
  let root: string;

  beforeEach(async () => {
    root = File.join(Dir.tmpdir(), `trails-app-update-${SecureRandom.hex(8)}`);
    await FileUtils.mkdirPAsync(root);
  });

  afterEach(async () => {
    await FileUtils.rmRfAsync(root);
  });

  it("reads from the loaded vite.config.ts whether development is one process", async () => {
    expect(await viteHandler(root)).toBeNull();
    const scope = File.join(root, "node_modules/@blazetrails");
    await FileUtils.mkdirPAsync(scope);
    FileUtils.lnS(
      new URL("../../vite-plugin-trails", import.meta.url).pathname,
      File.join(scope, "vite-plugin-trails"),
    );
    for (const [plugins, inProcess] of [
      ["[trailsPlugin()]", false],
      ["[trailsPlugin({ server: false })]", false],
      ["[trailsPlugin({ server: true })]", true],
      ["[trailsPlugin({ app: String({}), server: true })]", true],
      ["[\n// trailsPlugin({ server: true }),\ntrailsPlugin()]", false],
    ] as const) {
      await File.writeAsync(
        File.join(root, "vite.config.ts"),
        `import { trailsPlugin } from "@blazetrails/vite-plugin-trails";\nexport default { plugins: ${plugins} };\n`,
      );
      expect((await viteHandler(root)) !== null).toBe(inProcess);
    }
  }, 30_000);
});
