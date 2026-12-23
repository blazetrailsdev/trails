import { readFile } from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import { COMMANDS, TRAILS_ONLY } from "../lib/commands.js";

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../lib");

describe("COMMANDS", () => {
  it("holds every trails-only command", () => {
    expect(Object.keys(COMMANDS)).toEqual(expect.arrayContaining([...TRAILS_ONLY]));
  });

  for (const [name, command] of Object.entries(COMMANDS)) {
    if ("module" in command) {
      it(`${name} names a module exporting main and a description`, async () => {
        const text = await readFile(path.join(LIB, command.module), "utf8");
        expect(text).toMatch(/^export (async )?function main\(/m);
        expect(text).toMatch(/^export const description =\s*"[^"]+";/m);
      });
    } else if ("chain" in command) {
      it(`${name} chains only gates that exist`, () => {
        for (const [step] of command.chain) expect(Object.keys(COMMANDS)).toContain(step);
      });
    }
  }
});
