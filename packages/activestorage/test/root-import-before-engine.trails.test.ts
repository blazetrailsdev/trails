import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const packageDir = fileURLToPath(new URL("..", import.meta.url));

const script = `
const { Base } = await import("@blazetrails/activerecord");
await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
await Base.withConnection((c) =>
  c.execute("CREATE TABLE active_storage_blobs (id integer primary key, key varchar)"),
);
const { Blob } = await import("@blazetrails/activestorage");
console.log(Blob.tableName);
`;

describe("importing the activestorage root in a connected process", () => {
  it("prefixes Blob's table name with the engine's namespace", async () => {
    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(
        "node",
        ["--input-type=module", "-e", script],
        { cwd: packageDir },
        (error, out, err) => (error ? reject(new Error(err || error.message)) : resolve(out)),
      );
    });
    expect(stdout.trim().split("\n").at(-1)).toBe("active_storage_blobs");
  }, 120_000);
});
