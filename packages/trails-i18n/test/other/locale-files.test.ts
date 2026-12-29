import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { CheckLocales } from "../support/check-locales.js";

const LOCALE = File.expandPath("../../lib/rails/locale", import.meta.dirname);

interface Translations {
  date?: { order?: string[] };
  number?: { format?: { round_mode?: string } };
}

async function select(block: (translations: Translations) => boolean) {
  const files: string[] = [];
  for (const file of Dir.glob(File.join(LOCALE, "*.ts"))) {
    const [translations] = Object.values((await import(file)) as object);
    if (isPlainObject(translations) && block(translations)) files.push(File.basename(file));
  }
  return files;
}

describe("Locale files", () => {
  it("a pluralization file should have a corresponding locale.yml file", () => {
    expect(CheckLocales.orphanPluralizations()).toBeEmpty();
  });

  it.fails("a locale file should have a corresponding pluralization file", () => {
    expect(CheckLocales.orphanLocales()).toBeEmpty();
  });

  it("date.order should only contain year, month and day", async () => {
    const invalid = await select((translations) => {
      const order = translations.date?.order;
      return (
        order != null &&
        [...order]
          .map((element) => rbObjAsString(element))
          .sort()
          .join() !== "day,month,year"
      );
    });
    expect(invalid).toBeEmpty();
  });

  it("number.format.round_mode should be a BigDecimal rounding mode", async () => {
    const invalid = await select((translations) => {
      const mode = translations.number?.format?.round_mode;
      if (mode == null) return false;

      try {
        new BigDecimal("1.5").round(0, mode);
        return false;
      } catch (e) {
        if (!(e instanceof ArgumentError)) throw e;
        return true;
      }
    });
    expect(invalid).toBeEmpty();
  });
});
