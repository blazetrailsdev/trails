import { Gem } from "@blazetrails/ruby-compat/gem";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RUBY_ENGINE, RUBY_PLATFORM, RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";

import { Nokogiri } from "../namespaces.js";

export class VersionInfo {
  /** @internal */
  private static _instance: VersionInfo | null = null;

  static instance(): VersionInfo {
    return (this._instance ??= new VersionInfo());
  }

  isJruby(): string | null {
    const jrubyVersion = (TopLevel as { JRUBY_VERSION?: string }).JRUBY_VERSION;
    return RUBY_PLATFORM() === "java" ? (jrubyVersion ?? null) : null;
  }

  isWindows(): number | null {
    const index = RUBY_PLATFORM().search(/mingw|mswin/);
    return index === -1 ? null : index;
  }

  rubyMinor(): string {
    return new Gem.Version(RUBY_VERSION).segments().slice(0, 2).join(".");
  }

  engine(): string {
    return RUBY_ENGINE();
  }

  /** @missingRailsCall scan — PERMANENT */
  loadedLibxmlVersion(): InstanceType<typeof Gem.Version> {
    return new Gem.Version(
      [...Nokogiri.LIBXML_LOADED_VERSION!.matchAll(/^(\d+)(\d\d)(\d\d)(?!\d)/gm)][0]
        .slice(1)
        .map((s) => parseInt(s, 10))
        .join("."),
    );
  }

  compiledLibxmlVersion(): InstanceType<typeof Gem.Version> {
    return new Gem.Version(Nokogiri.LIBXML_COMPILED_VERSION!);
  }

  /** @missingRailsCall scan — PERMANENT */
  loadedLibxsltVersion(): InstanceType<typeof Gem.Version> {
    return new Gem.Version(
      [...Nokogiri.LIBXSLT_LOADED_VERSION!.matchAll(/^(\d+)(\d\d)(\d\d)(?!\d)/gm)][0]
        .slice(1)
        .map((s) => parseInt(s, 10))
        .join("."),
    );
  }

  compiledLibxsltVersion(): InstanceType<typeof Gem.Version> {
    return new Gem.Version(Nokogiri.LIBXSLT_COMPILED_VERSION!);
  }

  isLibxml2(): boolean {
    return "LIBXML_COMPILED_VERSION" in Nokogiri;
  }

  isLibxml2HasIconv(): boolean {
    return "LIBXML_ICONV_ENABLED" in Nokogiri && Nokogiri.LIBXML_ICONV_ENABLED!;
  }

  isLibxml2HasZlib(): boolean {
    return "LIBXML_ZLIB_ENABLED" in Nokogiri && Nokogiri.LIBXML_ZLIB_ENABLED!;
  }

  isLibxml2HasHttp(): boolean {
    return "LIBXML_HTTP_ENABLED" in Nokogiri && Nokogiri.LIBXML_HTTP_ENABLED!;
  }

  isLibxsltHasDatetime(): boolean {
    return "LIBXSLT_DATETIME_ENABLED" in Nokogiri && Nokogiri.LIBXSLT_DATETIME_ENABLED!;
  }

  isLibxml2UsingPackaged(): boolean {
    return this.isLibxml2() && Nokogiri.PACKAGED_LIBRARIES!;
  }

  isLibxml2UsingSystem(): boolean {
    return this.isLibxml2() && !this.isLibxml2UsingPackaged();
  }

  isLibxml2Precompiled(): boolean {
    return this.isLibxml2UsingPackaged() && Nokogiri.PRECOMPILED_LIBRARIES!;
  }

  warnings(): string[] {
    const warnings: string[] = [];

    if (this.isLibxml2()) {
      if (this.compiledLibxmlVersion().compare(this.loadedLibxmlVersion()) !== 0) {
        warnings.push(
          `Nokogiri was built against libxml version ${this.compiledLibxmlVersion()}, but has dynamically loaded ${this.loadedLibxmlVersion()}`,
        );
      }

      if (this.compiledLibxsltVersion().compare(this.loadedLibxsltVersion()) !== 0) {
        warnings.push(
          `Nokogiri was built against libxslt version ${this.compiledLibxsltVersion()}, but has dynamically loaded ${this.loadedLibxsltVersion()}`,
        );
      }
    }

    return warnings;
  }
}

export function usesLibxml(requirement: string | null = null): boolean {
  if (!VersionInfo.instance().isLibxml2()) return false;
  if (requirement == null) return true;

  return new Gem.Requirement(requirement).isSatisfiedBy(
    VersionInfo.instance().loadedLibxmlVersion(),
  );
}

export function usesGumbo(): boolean {
  return usesLibxml();
}

export function isJruby(): string | null {
  return VersionInfo.instance().isJruby();
}

export function libxml2Patches(): string[] {
  if (VersionInfo.instance().isLibxml2UsingPackaged()) {
    return Nokogiri.LIBXML2_PATCHES!;
  } else {
    return [];
  }
}

Nokogiri.LIBXML_COMPILED_VERSION = "2.15.1";
Nokogiri.LIBXML_LOADED_VERSION = "21501";
Nokogiri.PACKAGED_LIBRARIES = true;
Nokogiri.PRECOMPILED_LIBRARIES = true;
Nokogiri.LIBXML2_PATCHES = [];
Nokogiri.LIBXML_ICONV_ENABLED = false;
Nokogiri.LIBXML_ZLIB_ENABLED = false;
Nokogiri.LIBXML_HTTP_ENABLED = false;

Nokogiri.VersionInfo = VersionInfo;
