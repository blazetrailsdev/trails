import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { aValidLocaleFile } from "../../lib/i18n-spec/index.js";

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

describe("a locale module", () => {
  aValidLocaleFile(fixture("pt-BR.ts"));
});

describe("failure messages", () => {
  it("names the parse error", async () => {
    await expect(expect(fixture("unparseable.yml")).toBeParseable()).rejects.toThrow(
      /unparseable\.yml to be parseable but got :\n- /,
    );
  });

  it("lists the namespaces with invalid pluralization keys", async () => {
    await expect(
      expect(fixture("invalid_pluralization_keys.yml")).toHaveValidPluralizationKeys(),
    ).rejects.toThrow("in the following namespaces :\n- en.cats");
  });

  it("lists the keys outside the subset", async () => {
    await expect(
      expect(fixture("not_subset.yml")).toBeASubsetOf(fixture("en.yml")),
    ).rejects.toThrow("to not include :\n- dogs\n- itteh.bitteh.ceiling.doggeh");
  });

  it("lists the missing pluralization keys", async () => {
    await expect(
      expect(fixture("missing_pluralization_keys.yml")).not.toHaveMissingPluralizationKeys(),
    ).rejects.toThrow("the following pluralization keys :\n- ru.cats.few\n- ru.cats.many");
  });
});
