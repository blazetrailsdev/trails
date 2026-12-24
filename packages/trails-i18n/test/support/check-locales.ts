import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";

const RAILS = File.expandPath("../../lib/rails", import.meta.dirname);

export class CheckLocales {
  private static readonly pathToLocales = File.join(RAILS, "locale");
  private static readonly pathToPluralizations = File.join(RAILS, "pluralization");

  static listLocales(): string[] {
    const localeFiles = Dir.glob(File.join(this.pathToLocales, "**/*.ts"));
    return localeFiles.map((f) => File.basename(f, ".ts")).sort();
  }

  static listPluralizations(): string[] {
    const pluralizationFiles = Dir.glob(File.join(this.pathToPluralizations, "*.ts"));
    return pluralizationFiles.map((f) => File.basename(f, ".ts")).sort();
  }

  static orphanPluralizations(): string[] {
    const locales = this.listLocales();
    return this.listPluralizations().filter((locale) => !locales.includes(locale));
  }

  static orphanLocales(): string[] {
    const pluralizations = this.listPluralizations();
    return this.listLocales().filter((locale) => !pluralizations.includes(locale));
  }
}
