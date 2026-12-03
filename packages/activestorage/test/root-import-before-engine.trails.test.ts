import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

function runNode(source: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    execFile(
      "node",
      ["--input-type=module", "-e", source],
      { cwd: packageDir },
      (error, out, err) => (error ? reject(new Error(err || error.message)) : resolve(out)),
    );
  });
}

const packageDir = fileURLToPath(new URL("..", import.meta.url));

const script = `
const { Base } = await import("@blazetrails/activerecord");
await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
await import("@blazetrails/activestorage/engine.js");
const { Blob } = await import("@blazetrails/activestorage");
console.log(Blob.tableName);
`;

const trailtiesProbe = `
const { registerHooks } = await import("node:module");
const loaded = [];
registerHooks({
  load(url, context, nextLoad) {
    if (url.includes("/trailties/dist/")) loaded.push(url);
    return nextLoad(url, context);
  },
});
await import("@blazetrails/activerecord");
await import("@blazetrails/activestorage");
console.log(JSON.stringify(loaded));
`;

describe("importing the activestorage root in a connected process", () => {
  it("prefixes Blob's table name with the engine's namespace", async () => {
    const stdout = await runNode(script);
    expect(stdout.trim().split("\n").at(-1)).toBe("active_storage_blobs");
  }, 120_000);

  it("does not load trailties", async () => {
    const stdout = await runNode(trailtiesProbe);
    expect(stdout.trim().split("\n").at(-1)).toBe("[]");
  }, 120_000);
});
