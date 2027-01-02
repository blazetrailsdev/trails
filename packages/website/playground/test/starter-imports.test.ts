import { glob, readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { importSpecifiers, transpile } from "@blazetrails/browser-runtime/modules.ts";
import { PACKAGE_NAMES } from "@blazetrails/browser-runtime/package-names.ts";
import { DECLARED_ONLY } from "../scripts/declared-only.ts";
import { STARTERS } from "../scripts/images.ts";

async function unlisted(root: string, listed: readonly string[]): Promise<string[]> {
  const missing = new Set<string>();
  for await (const file of glob("{app,config,db,lib}/**/*.{ts,tse}", { cwd: root })) {
    const text = await readFile(root + file, "utf8");
    const found = file.endsWith(".ts")
      ? importSpecifiers(transpile(text, `/${file}`, "")).map(({ spec }) =>
          decodeURIComponent(spec),
        )
      : [...text.matchAll(/^import .*from "([^"]+)"|await import\("([^"]+)"/gm)].map(
          ([, from, dynamic]) => from ?? dynamic,
        );
    for (const name of found)
      if (name.startsWith("@blazetrails/") && !listed.includes(name))
        missing.add(`${file} imports ${name}, which package-names.ts does not list`);
  }
  return [...missing].sort();
}

describe("package-names.ts", () => {
  it.each(Object.entries(STARTERS))("lists what %s imports", async (id, [root]) => {
    const listed = [...PACKAGE_NAMES[id], ...(DECLARED_ONLY[id] ?? [])];
    expect(await unlisted(root, listed)).toEqual([]);
  });

  it("names the file and the specifier of an import it lacks", async () => {
    const passkeys = "@blazetrails/devise-webauthn/app/controllers/devise/passkeys-controller.js";
    const listed = PACKAGE_NAMES.devise.filter((name) => name !== passkeys);
    expect(await unlisted(STARTERS.devise[0], [...listed, ...DECLARED_ONLY.devise])).toEqual(
      ["everythings", "passkey-users"].map(
        (scope) =>
          `app/controllers/${scope}/passkeys-controller.ts imports ${passkeys}, which package-names.ts does not list`,
      ),
    );
  });
});
