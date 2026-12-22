import { describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { aValidLocaleFile } from "@blazetrails/vitest-matchers/i18n-spec";

const LOCALES = File.expandPath("../lib/rails/locales", import.meta.dirname);

const IGNORED_AS_VALID_LOCALES = ["zh-YUE", "pap-AW", "pap-CW"].map((locale) =>
  File.join(LOCALES, `${locale}.ts`),
);

for (const localeFile of Dir.glob(File.join(LOCALES, "*.ts"))) {
  describe(`a devise-i18n rails/locales/${File.basename(localeFile)} locale file`, () => {
    if (!IGNORED_AS_VALID_LOCALES.includes(localeFile)) aValidLocaleFile(localeFile);
    it("expect(locale_file).to be_a_subset_of 'rails/locales/en.yml'", async () => {
      await expect(localeFile).toBeASubsetOf(File.join(LOCALES, "en.ts"));
    });
  });
}
