import * as fs from "node:fs";
import * as path from "node:path";

import { YAML } from "@blazetrails/ruby-compat/yaml";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

type Node = string | { [key: string]: Node };

describe("locales", () => {
  useTestCase();

  const counts: Record<string, string[]> = {
    Arabic: ["zero", "one", "two", "few", "many", "other"],
    EastSlavic: ["one", "few", "many", "other"],
    OneOther: ["one", "other"],
    OneUptoTwoOther: ["one", "other"],
    Other: ["other"],
    Polish: ["one", "few", "many", "other"],
    Romanian: ["one", "few", "other"],
    WestSlavic: ["one", "few", "other"],
  };

  const isHash = (node: unknown): node is Record<string, Node> =>
    typeof node === "object" && node !== null;
  const localesDir = String(Pagy.ROOT.join("locales"));
  const plain = (node: unknown): Node =>
    node instanceof Map
      ? Object.fromEntries([...node].map(([key, value]) => [key, plain(value)]))
      : (node as Node);
  const load = (file: string): Record<string, { pagy: Record<string, Node> }> =>
    plain(YAML.safeLoad(fs.readFileSync(path.join(localesDir, file), "utf8"))) as never;
  const reference = load("en.yml")["en"]["pagy"];
  const placeholders = (node: Node): string[] =>
    isHash(node)
      ? Object.values(node).flatMap(placeholders)
      : [...String(node).matchAll(/%\{(\w+)\}/g)].map((m) => m[1]);
  const unknown = (node: Node, referenceNode: Node): string[] => {
    if (
      isHash(node) &&
      isHash(referenceNode) &&
      Object.keys(node).every((key) => key in referenceNode)
    ) {
      return Object.entries(node).flatMap(([key, value]) => unknown(value, referenceNode[key]));
    } else {
      const known = placeholders(referenceNode);
      return placeholders(node).filter((p) => !known.includes(p));
    }
  };

  const strings = (node: Node): string[] =>
    isHash(node) ? Object.values(node).flatMap(strings) : [String(node)];
  const scripts = [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u];

  for (const basename of fs
    .readdirSync(localesDir)
    .filter((f) => f.endsWith(".yml"))
    .sort()) {
    const locale = path.basename(basename, ".yml");
    const content = fs.readFileSync(path.join(localesDir, basename), "utf8");
    const comment = (content.split("\n")[0] ?? "").trim();
    const data = load(basename);
    const pagy = data[locale]["pagy"];
    const p11n = pagy["p11n"] as string;
    delete pagy["p11n"];

    describe(`locale file ${basename}`, () => {
      it("includes a header comment referencing the documentation", () => {
        expect(comment).toMatch("https://ddnexus.github.io/pagy/resources/i18n");
      });

      it("uses only the placeholders of the reference dictionary", () => {
        expect(unknown(pagy, reference)).toBeEmpty();
      });

      it("does not mix letters of different alphabets in a word", () => {
        const mixed = strings(pagy)
          .flatMap((string) => string.match(/[\p{L}\p{M}]+/gu) ?? [])
          .filter((word) => scripts.filter((script) => script.test(word)).length > 1);
        expect(mixed).toBeEmpty();
      });

      it(`implements the ${p11n} pluralization rules consistently`, () => {
        const countKeys = counts[p11n];
        const ariaLabel = pagy["aria_label"] as Record<string, Node>;

        /* eslint-disable vitest/no-conditional-in-test, vitest/no-conditional-expect -- mirrors `if p11n == 'Other'` (locales_test.rb:69) */
        if (p11n === "Other") {
          expect(pagy["item_name"]).toBeTypeOf("string");
          expect(ariaLabel["nav"]).toBeTypeOf("string");
        } else {
          expect(pagy["item_name"]).toBeTypeOf("object");
          expect(
            Object.keys(pagy["item_name"]).sort(),
            `pagy.item_name keys should match ${p11n} keys: ${countKeys.join(", ")}`,
          ).toEqual([...countKeys].sort());

          expect(ariaLabel["nav"]).toBeTypeOf("object");
          expect(
            Object.keys(ariaLabel["nav"]).sort(),
            `pagy.aria_label.nav keys should match ${p11n} keys: ${countKeys.join(", ")}`,
          ).toEqual([...countKeys].sort());
        }
        /* eslint-enable vitest/no-conditional-in-test, vitest/no-conditional-expect */
      });
    });
  }
});
