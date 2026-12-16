import { from } from "@blazetrails/activesupport";
import { equals as cmpEquals, type Comparable } from "@blazetrails/ruby-compat/comparable";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { scrub } from "@blazetrails/ruby-compat/string/scrub";
import { trTrans } from "@blazetrails/ruby-compat/string/tr";

export class Filename implements Comparable {
  private filename: string;

  static wrap(filename: Filename | string): Filename {
    return filename instanceof this ? filename : new this(filename);
  }

  constructor(filename: string) {
    this.filename = filename;
  }

  base(): string {
    return File.basename(this.sanitized(), this.extensionWithDelimiter());
  }

  extensionWithDelimiter(): string {
    return File.extname(this.sanitized());
  }

  extensionWithoutDelimiter(): string {
    return rbObjAsString(from(this.extensionWithDelimiter(), 1));
  }

  extension(): string {
    return this.extensionWithoutDelimiter();
  }

  /** @missingRailsCall encode — PERMANENT */
  sanitized(): string {
    return trTrans(
      strip(scrub(this.filename, "\uFFFD")),
      '\u202E\u0000%$|:;/<>?*"\t\r\n\\',
      "-",
      false,
    );
  }

  toString(): string {
    return this.sanitized().toString();
  }

  /** @noRailsEquivalent PERMANENT */
  toStr(): string {
    return this.toString();
  }

  asJson(): string {
    return this.toString();
  }

  /** @noRailsEquivalent PERMANENT */
  toJSON(): string {
    return this.asJson();
  }

  /** @noRailsEquivalent PERMANENT */
  compareTo(other: unknown): number | null {
    const a = this.toString().toLowerCase();
    const b = rbObjAsString(other).toLowerCase();
    return a < b ? -1 : a > b ? 1 : 0;
  }

  equals(other: unknown): boolean {
    return cmpEquals.call(this, other);
  }
}
