import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { raised } from "../../../helpers/raised.js";

const TestRule = {
  pluralFor(count: number): string {
    switch (count) {
      case 0:
        return "zero";
      case 1:
        return "one";
      default:
        return "other";
    }
  },
};
(Pagy.I18n.P11n as Record<string, unknown>).TestRule = TestRule;

describe("Pagy::I18n Specs", () => {
  useTestCase();

  const i18n = Pagy.I18n;

  function captureErr(block: () => void): string {
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      block();
      return spy.mock.calls.map(([chunk]) => String(chunk)).join("");
    } finally {
      spy.mockRestore();
    }
  }

  describe("configuration", () => {
    afterEach(() => {
      i18n.setLocale(null);
    });

    it("defaults to en", () => {
      expect(i18n.locale()).toBe("en");
    });

    it("stores locale per thread", async () => {
      i18n.setLocale("es");
      expect(i18n.locale()).toBe("es");

      await new Thread(() => {
        expect(i18n.locale()).toBe("en");
        i18n.setLocale("it");
        expect(i18n.locale()).toBe("it");
      }).join();

      expect(i18n.locale()).toBe("es");
    });

    it("has default pathnames", () => {
      expect(i18n.pathnames().map(String)).toContain(String(Pagy.ROOT.join("locales")));
    });

    it("accepts BCP 47 shaped locales", () => {
      i18n.setLocale("pt-BR");
      expect(i18n.locale()).toBe("pt-BR");

      i18n.setLocale("zh-Hant-CN");
      expect(i18n.locale()).toBe("zh-Hant-CN");
    });

    it("silently falls back to the default for invalid or path-like locales", () => {
      for (const bad of ["/etc/passwd", "../../config/secrets", "en_US", "en;rm", ""]) {
        i18n.setLocale(bad);
        expect(i18n.locale()).toBe("en");
      }
    });
  });

  describe("translation logic", () => {
    let tmpDir: string;
    let originalPathnames: Pathname[];
    let originalLocales: ReturnType<typeof i18n.locales>;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pagy-i18n-"));
      const content = `test:
  pagy:
    p11n: 'TestRule'
    simple: 'Simple'
    nested:
      key: 'Nested'
    plural:
      zero: 'Zero'
      one: 'One'
      other: 'Other'
    vars: "Hello %{name}!"
`;
      fs.writeFileSync(path.join(tmpDir, "test.yml"), content);

      originalPathnames = [...i18n.pathnames()];
      originalLocales = { ...i18n.locales() };

      i18n.pathnames().push(new Pathname(tmpDir));
      i18n.setLocale("test");
    });

    afterEach(() => {
      i18n.pathnames().splice(0, Infinity, ...originalPathnames);
      const locales = i18n.locales();
      for (const key of Object.keys(locales)) delete locales[key];
      Object.assign(locales, originalLocales);
      i18n.setLocale(null);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it("loads and flattens keys", () => {
      expect(i18n.translate("pagy.simple")).toBe("Simple");
      expect(i18n.translate("pagy.nested.key")).toBe("Nested");
    });

    it("interpolates variables", () => {
      expect(i18n.translate("pagy.vars", { name: "World" })).toBe("Hello World!");
      expect(i18n.translate("pagy.vars", { other: "Ignored" })).toBe("Hello %{name}!");
    });

    it("handles pluralization via P11n class", () => {
      expect(i18n.translate("pagy.plural", { count: 0 })).toBe("Zero");
      expect(i18n.translate("pagy.plural", { count: 1 })).toBe("One");
      expect(i18n.translate("pagy.plural", { count: 10 })).toBe("Other");
    });

    it("handles missing keys", () => {
      const msg = i18n.translate("pagy.missing");
      expect(msg).toBe('[translation missing: "pagy.missing"]');
    });

    it("falls back to en for missing locale file", () => {
      const locales = i18n.locales();
      for (const key of Object.keys(locales)) delete locales[key];
      i18n.setLocale("unknown");
      const err = captureErr(() => {
        expect(i18n.translate("pagy.item_name", { count: 1 })).toBe("item");
      });
      expect(err).toMatch(
        'Pagy::I18n: missing dictionary file for "unknown" locale; using "en" instead',
      );
    });

    it("falls back to en using cached locale", () => {
      i18n.setLocale("en");
      i18n.translate("pagy.item_name", { count: 1 });
      i18n.setLocale("zz");
      const err = captureErr(() => {
        expect(i18n.translate("pagy.item_name", { count: 1 })).toBe("item");
      });
      expect(err).toMatch(
        'Pagy::I18n: missing dictionary file for "zz" locale; using "en" instead',
      );
    });

    it("raises error for missing pagy key", () => {
      fs.writeFileSync(path.join(tmpDir, "broken.yml"), "broken:\n  other: key");
      i18n.setLocale("broken");
      expect(() => i18n.translate("foo")).toThrow(Pagy.I18n.KeyError);
      expect(raised(() => i18n.translate("foo")).message).toMatch(
        `missing 'pagy' key in "broken" locale`,
      );
    });

    it("raises error for missing p11n key", () => {
      fs.writeFileSync(path.join(tmpDir, "badp.yml"), "badp:\n  pagy:\n    key: 'val'");
      i18n.setLocale("badp");
      expect(() => i18n.translate("foo")).toThrow(Pagy.I18n.KeyError);
      expect(raised(() => i18n.translate("foo")).message).toMatch(
        `missing 'p11n' key in "badp" locale`,
      );
    });

    it("caches loaded locales", () => {
      expect(i18n.locales()["test"] ?? null).toBeNull();
      i18n.translate("pagy.simple");

      const entry = i18n.locales()["test"];
      expect(entry).toBeInstanceOf(Array);
      expect(entry[0]).toBeInstanceOf(Object);
      expect(entry[1]).toBe(TestRule);

      entry[0]["pagy.simple"] = "Cached";
      expect(i18n.translate("pagy.simple")).toBe("Cached");
    });
  });

  describe("default locale integration", () => {
    it("translates using built-in en locale", () => {
      i18n.setLocale("en");
      expect(i18n.translate("pagy.aria_label.next")).toBe("Next");
      expect(i18n.translate("pagy.item_name", { count: 1 })).toBe("item");
      expect(i18n.translate("pagy.item_name", { count: 2 })).toBe("items");
    });
  });
});
