import { Gem } from "@blazetrails/ruby-compat/gem";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import {
  RUBY_DESCRIPTION,
  RUBY_ENGINE,
  RUBY_PLATFORM,
  RUBY_VERSION,
} from "@blazetrails/ruby-compat/ruby-platform";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { YAML } from "@blazetrails/ruby-compat/yaml";

import { Nokogiri } from "../namespaces.js";
import "./constant.js";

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

  /** @inventedArm if — PERMANENT */
  warnings(): string[] {
    const warnings: string[] = [];

    if (this.isLibxml2()) {
      if (this.compiledLibxmlVersion().compare(this.loadedLibxmlVersion()) !== 0) {
        warnings.push(
          `Nokogiri was built against libxml version ${this.compiledLibxmlVersion()}, but has dynamically loaded ${this.loadedLibxmlVersion()}`,
        );
      }

      if ("LIBXSLT_COMPILED_VERSION" in Nokogiri) {
        if (this.compiledLibxsltVersion().compare(this.loadedLibxsltVersion()) !== 0) {
          warnings.push(
            `Nokogiri was built against libxslt version ${this.compiledLibxsltVersion()}, but has dynamically loaded ${this.loadedLibxsltVersion()}`,
          );
        }
      }
    }

    return warnings;
  }

  /**
   * @missingRailsCall expand_path — PERMANENT
   * @missingRailsCall join — PERMANENT
   * @missingRailsCall dirname — PERMANENT
   * @missingRailsCall shellescape — PERMANENT
   * @missingRailsCall exist? — PERMANENT
   * @missingRailsCall local — PERMANENT
   */
  toHash(): {
    warnings: string[];
    nokogiri: { version: string };
    ruby: {
      version: string;
      platform: string;
      description: string;
      engine: string;
      jruby?: string;
    };
    libxml?: Record<string, unknown> & { patches?: string[] };
    libxslt?: Record<string, unknown>;
    other_libraries?: Record<string, string>;
  } {
    const vi = {} as ReturnType<VersionInfo["toHash"]>;
    vi["warnings"] = [];
    const nokogiri = {} as (typeof vi)["nokogiri"];
    nokogiri["version"] = Nokogiri.VERSION;
    vi["nokogiri"] = nokogiri;
    const ruby = {} as (typeof vi)["ruby"];
    ruby["version"] = RUBY_VERSION;
    ruby["platform"] = RUBY_PLATFORM();
    ruby["description"] = RUBY_DESCRIPTION();
    ruby["engine"] = this.engine();
    if (this.isJruby() != null) ruby["jruby"] = this.isJruby()!;
    vi["ruby"] = ruby;

    if (this.isLibxml2()) {
      const libxml: NonNullable<(typeof vi)["libxml"]> = {};
      if (this.isLibxml2UsingPackaged()) {
        libxml["source"] = "packaged";
        libxml["precompiled"] = this.isLibxml2Precompiled();
        libxml["patches"] = Nokogiri.LIBXML2_PATCHES;
      } else {
        libxml["source"] = "system";
      }
      libxml["memory_management"] = Nokogiri.LIBXML_MEMORY_MANAGEMENT;
      libxml["iconv_enabled"] = this.isLibxml2HasIconv();
      libxml["zlib_enabled"] = this.isLibxml2HasZlib();
      libxml["http_enabled"] = this.isLibxml2HasHttp();
      libxml["compiled"] = this.compiledLibxmlVersion().toString();
      libxml["loaded"] = this.loadedLibxmlVersion().toString();
      vi["libxml"] = libxml;

      if ("LIBXSLT_COMPILED_VERSION" in Nokogiri) {
        const libxslt: NonNullable<(typeof vi)["libxslt"]> = {};
        if (this.isLibxml2UsingPackaged()) {
          libxslt["source"] = "packaged";
          libxslt["precompiled"] = this.isLibxml2Precompiled();
          libxslt["patches"] = Nokogiri.LIBXSLT_PATCHES;
        } else {
          libxslt["source"] = "system";
        }
        libxslt["datetime_enabled"] = this.isLibxsltHasDatetime();
        libxslt["compiled"] = this.compiledLibxsltVersion().toString();
        libxslt["loaded"] = this.loadedLibxsltVersion().toString();
        vi["libxslt"] = libxslt;
      }

      vi["warnings"] = this.warnings();
    }

    if ("OTHER_LIBRARY_VERSIONS" in Nokogiri) {
      const pairs = Nokogiri.OTHER_LIBRARY_VERSIONS!.split(/[,:]/);
      const otherLibraries: Record<string, string> = {};
      for (let i = 0; i < pairs.length; i += 2) otherLibraries[pairs[i]] = pairs[i + 1];
      vi["other_libraries"] = otherLibraries;
    } else if (this.isJruby() != null) {
      const ol: Record<string, string> = {};
      for (const [k, v] of Object.entries(Nokogiri.JAR_DEPENDENCIES!)) {
        ol[k] = v;
      }
      vi["other_libraries"] = ol;
    }

    return vi;
  }

  /** @missingRailsArgs join — PERMANENT */
  toMarkdown(): string {
    return (
      `# Nokogiri (${Nokogiri.VERSION})\n` +
      YAML.dump(this.toHash())
        .split(/(?<=\n)/)
        .map((line) => `    ${line}`)
        .join("")
    );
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
    return Nokogiri.VERSION_INFO["libxml"]!["patches"]!;
  } else {
    return [];
  }
}

Nokogiri.LIBXML_COMPILED_VERSION = "2.15.1";
Nokogiri.LIBXML_LOADED_VERSION = "21501";
Nokogiri.PACKAGED_LIBRARIES = true;
Nokogiri.PRECOMPILED_LIBRARIES = true;
Nokogiri.LIBXML2_PATCHES = [];
Nokogiri.LIBXML_MEMORY_MANAGEMENT = "default";
Nokogiri.LIBXML_ICONV_ENABLED = false;
Nokogiri.LIBXML_ZLIB_ENABLED = false;
Nokogiri.LIBXML_HTTP_ENABLED = false;

Nokogiri.VersionInfo = VersionInfo;

for (const warning of VersionInfo.instance().warnings()) {
  warn(`WARNING: ${warning}`);
}

Nokogiri.VERSION_INFO = VersionInfo.instance().toHash();
