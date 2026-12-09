import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import * as GemI18n from "@blazetrails/i18n";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";

describe("Pagy::Configurable Specs", () => {
  useTestCase();

  describe("sync_javascript", () => {
    let destination: string;
    const allFiles = ["pagy.mjs", "pagy.js", "pagy.min.js"];

    beforeEach(() => {
      destination = fs.mkdtempSync(path.join(os.tmpdir(), "pagy-"));
    });
    afterEach(() => {
      fs.rmSync(destination, { recursive: true, force: true });
    });

    it("copies specified javascript targets", () => {
      const targets = ["pagy.js", "pagy.min.js"];
      Pagy.sync("javascript", destination, ...targets);

      for (const file of targets) {
        expect(fs.existsSync(path.join(destination, file)), `Expected ${file} to be copied`).toBe(
          true,
        );
      }

      for (const file of ["pagy.mjs"]) {
        expect(
          fs.existsSync(path.join(destination, file)),
          `Did NOT expect ${file} to be copied`,
        ).toBe(false);
      }
    });

    it("raises an error if source file does not exist", () => {
      expect(() => Pagy.sync("javascript", destination, "nonexistent")).toThrow(Pagy.InternalError);
    });

    it("overwrites existing files", async () => {
      const file = "pagy.js";
      fs.writeFileSync(path.join(destination, file), "");
      const originalMtime = fs.statSync(path.join(destination, file)).mtimeMs;
      await new Promise((resolve) => setTimeout(resolve, 100));

      Pagy.sync("javascript", destination, "pagy.js");

      expect(fs.existsSync(path.join(destination, file)), `Expected ${file} to be copied`).toBe(
        true,
      );
      expect(
        originalMtime < fs.statSync(path.join(destination, file)).mtimeMs,
        "File should have been overwritten",
      ).toBe(true);
    });

    it("handles paths with Pathname objects", () => {
      const destinationPath = new Pathname(destination);
      Pagy.sync("javascript", destinationPath, ...allFiles);

      for (const file of allFiles) {
        expect(destinationPath.join(file).isExist(), `Expected ${file} to be copied`).toBe(true);
      }
    });
  });

  describe("dev_tools", () => {
    const read = (file: string): string => fs.readFileSync(String(Pagy.ROOT.join(file)), "utf8");
    const jsContent = (): string => read("javascripts/wand.js");
    const cssContent = (): string => read("stylesheets/pagy.css");

    it("generates the wand tag with default scale", () => {
      const generatedHtml = Pagy.devTools();

      expect(generatedHtml).toMatch(
        `<script id="pagy-wand" data-scale="1.0">\n  ${jsContent()}\n</script>`,
      );
      expect(generatedHtml).toMatch(`<style id="pagy-wand-default">\n  ${cssContent()}\n</style>`);
    });

    it("generates the wand tag with custom fractional scale", () => {
      const generatedHtml = Pagy.devTools({ wandScale: 2.5 });

      expect(generatedHtml).toMatch(
        `<script id="pagy-wand" data-scale="2.5">\n  ${jsContent()}\n</script>`,
      );
      expect(generatedHtml).toMatch(`<style id="pagy-wand-default">\n  ${cssContent()}\n</style>`);
    });

    it("neutralizes a non-numeric wand_scale (no attribute injection)", () => {
      const generatedHtml = Pagy.devTools({ wandScale: `1"></script><script>alert(1)</script>` });

      expect(generatedHtml).toMatch(/<script id="pagy-wand" data-scale="1\.0">/);
      expect(generatedHtml).not.toContain("<script>alert(1)</script>");
    });
  });

  describe("translate_with_the_slower_i18n_gem!", () => {
    let originalPagyI18n: typeof Pagy.I18n;
    let originalGemLoadPath: ReturnType<typeof GemI18n.loadPath>;

    beforeEach(async () => {
      originalPagyI18n = Pagy.I18n;
      originalGemLoadPath = [...GemI18n.loadPath()];
      GemI18n.registerFileReader((filename) => fs.promises.readFile(filename, "utf8"));

      await Pagy.translateWithTheSlowerI18nGemBang();
    });

    afterEach(async () => {
      Pagy.I18n = originalPagyI18n;
      await GemI18n.setLoadPath(originalGemLoadPath);
    });

    it("does not conflict with the I18n gem namespace", () => {
      GemI18n.backend().storeTranslations("en", { test: "Success" });
      expect(GemI18n.t("test")).toBe("Success");
    });

    it("is the actual gem module", () => {
      expect(Pagy.I18n).toBe(TopLevel.I18n);
      expect((Pagy.I18n as unknown as typeof GemI18n).VERSION).toBe(GemI18n.VERSION);
    });

    it("pluralizes using the gem", () => {
      expect(Pagy.I18n.translate("pagy.aria_label.previous")).toBe("Previous");
      expect(Pagy.I18n.translate("pagy.item_name", { count: 0 })).toBe("items");
      expect(Pagy.I18n.translate("pagy.item_name", { count: 1 })).toBe("item");
      expect(Pagy.I18n.translate("pagy.item_name", { count: 10 })).toBe("items");
    });

    it("handles missing paths", () => {
      expect(Pagy.I18n.translate("pagy.not_here")).toBe("Translation missing: en.pagy.not_here");
    });

    it("integration: renders info_tag using the gem", () => {
      expect(new Pagy.Offset({ count: 0 }).infoTag()).toMatchInlineSnapshot(
        `"<span class="pagy info">No items found</span>"`,
      );
      expect(new Pagy.Offset({ count: 1 }).infoTag()).toMatchInlineSnapshot(
        `"<span class="pagy info">Displaying 1 item</span>"`,
      );
      expect(new Pagy.Offset({ count: 13 }).infoTag()).toMatchInlineSnapshot(
        `"<span class="pagy info">Displaying 13 items</span>"`,
      );
      expect(new Pagy.Offset({ count: 100, page: 3 }).infoTag()).toMatchInlineSnapshot(
        `"<span class="pagy info">Displaying items 41-60 of 100 in total</span>"`,
      );
    });
  });
});
