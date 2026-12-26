import { cmp, Comparable } from "@blazetrails/ruby-compat/comparable";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbIntegerTypeP, toI } from "@blazetrails/ruby-compat/numeric";
import { isValidEncoding, rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { stringValue } from "@blazetrails/ruby-compat/string/support";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include Comparable`; the class/interface merge is how the mixin surfaces on the type side. */
export interface SemVer extends Included<typeof Comparable> {}

export class SemVer {
  static readonly NUMERIC = /0|[1-9]\d*/;
  static readonly PRERELEASE_IDENTIFIER = /0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*/;
  static readonly BUILD_IDENTIFIER = /[0-9a-zA-Z-]+/;
  static readonly PATTERN = new RegExp(
    `^[vV]?` +
      `(?<major>${SemVer.NUMERIC.source})` +
      `(?:\\.(?<minor>${SemVer.NUMERIC.source}))?` +
      `(?:\\.(?<patch>${SemVer.NUMERIC.source}))?` +
      `(?:-(?<prerelease>(?:${SemVer.PRERELEASE_IDENTIFIER.source})(?:\\.(?:${SemVer.PRERELEASE_IDENTIFIER.source}))*))?` +
      `(?:\\+(?<build>${SemVer.BUILD_IDENTIFIER.source}(?:\\.${SemVer.BUILD_IDENTIFIER.source})*))?$`,
  );
  static readonly EMPTY: readonly never[] = Object.freeze([]);

  static parse(string: unknown): SemVer | null {
    if (!(typeof string === "string" || string instanceof Uint8Array)) return null;
    if (string instanceof Uint8Array) {
      const encoding = rbObjEncoding(string);
      if (!isValidEncoding(string, encoding) || !encoding.isAsciiCompatible()) return null;
    }

    const match = this.PATTERN.exec(stringValue(string));
    if (!match) return null;

    const groups = match.groups as Record<string, string | undefined>;
    const prerelease = groups.prerelease
      ?.split(".")
      .map((identifier) => (/^\d+$/.test(identifier) ? toI(identifier) : identifier));

    return new this({
      major: toI(groups.major),
      minor: toI(groups.minor),
      patch: toI(groups.patch),
      prerelease: prerelease ?? this.EMPTY,
      build: groups.build?.split(".") ?? this.EMPTY,
    });
  }

  readonly major: number | bigint;
  readonly minor: number | bigint;
  readonly patch: number | bigint;
  readonly prerelease: readonly (string | number | bigint)[];
  readonly build: readonly string[];

  constructor({
    major,
    minor,
    patch,
    prerelease,
    build,
  }: {
    major: number | bigint;
    minor: number | bigint;
    patch: number | bigint;
    prerelease: readonly (string | number | bigint)[];
    build: readonly string[];
  }) {
    this.major = major;
    this.minor = minor;
    this.patch = patch;
    this.prerelease = Object.freeze(prerelease);
    this.build = Object.freeze(build);
    this.precedence = Object.freeze([
      major,
      minor,
      patch,
      prerelease.length === 0 ? 1 : 0,
      prerelease.map((id) => (rbIntegerTypeP(id) ? [0, id] : [1, id])),
    ]);
    Object.freeze(this);
  }

  compareTo(other: unknown): number | null {
    if (!(other instanceof SemVer)) return null;

    return cmp(this.precedence, other.precedence);
  }

  toString(): string {
    let string = `${this.major}.${this.minor}.${this.patch}`;
    if (this.prerelease.length > 0) string += `-${this.prerelease.join(".")}`;
    if (this.build.length > 0) string += `+${this.build.join(".")}`;
    return string;
  }

  /** @internal */
  protected readonly precedence: readonly unknown[];
}
include(SemVer, Comparable);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SemVer, null, "Flipper::SemVer"]]);
