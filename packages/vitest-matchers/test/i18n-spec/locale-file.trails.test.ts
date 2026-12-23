import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { LocaleFile } from "../../lib/i18n-spec/index.js";

describe("I18nSpec::LocaleFile", () => {
  let dir: string;

  beforeEach(() => {
    dir = Dir.mktmpdir();
  });

  afterEach(() => {
    FileUtils.rmRf(dir);
  });

  function localeModule(source: string): LocaleFile {
    const filepath = File.join(dir, "en.ts");
    File.write(filepath, source);
    return new LocaleFile(filepath);
  }

  it("identifies a UN M49 region", async () => {
    const localeFile = new LocaleFile("test.yml");
    localeFile.content = () => "es-419:\n  hello: world";
    const locale = await localeFile.locale();
    expect(locale.region!.code).toEqual("419");
    expect(locale.isValid()).toBe(true);
  });

  it("is not parseable when a locale module has a syntax error", async () => {
    const localeFile = localeModule("export const en = { a: ;");
    expect(await localeFile.isParseable()).toBe(false);
    expect(localeFile.errors.unparseable).not.toBeNil();
  });

  it("raises when a locale module is missing", async () => {
    const localeFile = new LocaleFile(File.join(dir, "missing.ts"));
    await expect(localeFile.isParseable()).rejects.toThrow(/Cannot find module/);
  });

  it("raises when an import inside a locale module fails", async () => {
    const localeFile = localeModule('import "./nope.js";\nexport const en = {};');
    await expect(localeFile.isParseable()).rejects.toThrow(/Cannot find module/);
  });
});
