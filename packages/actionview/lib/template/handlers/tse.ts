import { chomp, classAttribute, isBlank, tokenize } from "@blazetrails/activesupport";
import { b } from "@blazetrails/ruby-compat/string/b";
import { encode } from "@blazetrails/ruby-compat/string/encode";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import {
  forceEncoding,
  isValidEncoding,
  rbObjEncoding,
} from "@blazetrails/ruby-compat/string/force-encoding";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbStrEnumerateLines } from "@blazetrails/ruby-compat/string/each";
import {
  compileJs,
  unmarkBlocks,
  type EmitJsOptions,
  type EmitResult,
} from "@blazetrails/tse-compiler";
import { ENCODING_FLAG } from "../../action-view.js";
import { ActionView } from "../../namespaces.js";
import { WrongEncodingError } from "../error.js";
import type { TemplateHandler } from "../handlers.js";
export class LocationParsingError extends Error {
  override name = "LocationParsingError";
}

/** @noRailsEquivalent PERMANENT */
export interface BacktraceLocation {
  lineno: number;
  column?: number;
}

export interface Spot {
  snippet: string;
  firstLineno: number;
  lastLineno: number;
  firstColumn: number;
  lastColumn: number;
  scriptLines?: string[];
}

type OffsetToken = [name: string, str: string | null, offset: number];

export interface TseTemplate {
  type?: unknown;
  format?: string | null;
  shortIdentifier?: string | null;
}

export type TseImplementation = (source: string, options?: EmitJsOptions) => EmitResult;

export class TSE implements TemplateHandler {
  declare static tseTrimMode: string;
  declare static isTseTrimMode: boolean;
  declare static tseImplementation: TseImplementation;
  declare static isTseImplementation: boolean;
  declare static escapeIgnoreList: string[];
  declare static isEscapeIgnoreList: boolean;
  declare static stripTrailingNewlines: boolean;
  declare static isStripTrailingNewlines: boolean;
  declare stripTrailingNewlines: boolean;

  static readonly ENCODING_TAG = new RegExp(`^(<%${ENCODING_FLAG}-?%>)[ \\t]*`);

  static {
    classAttribute.call(this, "tseTrimMode", { default: "-" });
    classAttribute.call(this, "tseImplementation", { default: compileJs });
    classAttribute.call(this, "escapeIgnoreList", { default: ["text/plain"] });
    classAttribute.call(this, "stripTrailingNewlines", { default: false });
  }

  static call(template: TseTemplate, source: string): string {
    return new this().call(template, source);
  }

  supportsStreaming(): boolean {
    return true;
  }

  handlesEncoding(): boolean {
    return true;
  }

  /** @inventedArm unmarkBlocks — PERMANENT */
  translateLocation(
    spot: Spot,
    _backtraceLocation: BacktraceLocation | null,
    source: string,
  ): Spot | null {
    try {
      const compiled = spot.scriptLines ?? [];
      const highlight = compiled[spot.firstLineno - 1]?.slice(
        spot.firstColumn - 1,
        spot.lastColumn,
      );
      if (isBlank(highlight)) return null;

      const sourceLines = rbStrEnumerateLines(source, []);
      const linenoDelta = this.findLinenoOffset(
        compiled,
        sourceLines,
        highlight!,
        spot.firstLineno,
      );

      const tokens = tokenize(sourceLines[spot.firstLineno - linenoDelta - 1]);
      const [snippet, errorColumn] = unmarkBlocks(spot.snippet, spot.firstColumn);
      const columnDelta =
        spot.firstColumn - errorColumn + this.findOffset(snippet, tokens, errorColumn);

      spot.firstLineno -= linenoDelta;
      spot.lastLineno -= linenoDelta;
      spot.firstColumn -= columnDelta;
      spot.lastColumn -= columnDelta;
      spot.scriptLines = sourceLines;

      return spot;
    } catch (e) {
      if (e instanceof NotImplementedError || e instanceof LocationParsingError) return null;
      throw e;
    }
  }

  /**
   * @missingRailsCall include? — PERMANENT
   * @missingRailsArgs encode! — PERMANENT
   */
  call(template: TseTemplate, source: string): string {
    const ctor = this.constructor as typeof TSE;
    const templateSource = b(source);

    let encoding: string | null = null;
    let scanned = "";
    for (const byte of templateSource) scanned += String.fromCharCode(byte);
    scanned = scanned.replace(ctor.ENCODING_TAG, (_tag, _comment, name: string) => {
      encoding = name;
      return "";
    });
    let tse = forceEncoding(
      Uint8Array.from(scanned, (c) => c.charCodeAt(0)),
      this.validEncoding(source, encoding),
    );

    tse = encode(tse, Encoding.defaultInternal ?? Encoding.UTF_8);

    const prepared = this.stripTrailingNewlines ? chomp(tse as string) : (tse as string);
    const options: EmitJsOptions = {
      escapeIgnore: ctor.escapeIgnoreList.some((type) => rbEqual(type, template.type)),
      trim: ctor.tseTrimMode === "-",
      async: true,
    };
    if (
      ActionView.Base.annotateRenderedViewWithFilenames &&
      template.format === ":html" &&
      template.shortIdentifier
    ) {
      const id = template.shortIdentifier;
      options.preamble = `_ob.safeAppend(${JSON.stringify(`<!-- BEGIN ${id}\n-->`)});`;
      options.postamble = `_ob.safeAppend(${JSON.stringify(`<!-- END ${id} -->`)});`;
    }
    const result = ctor.tseImplementation(prepared, options);
    return result.code
      .replace(
        /^\s*export\s+default\s+(?:async\s+)?function\s+render\(context, localAssigns\)\s*\{/u,
        "const context = this;",
      )
      .replace(/\}\n$/u, "");
  }

  /** @internal */
  private validEncoding(string: string | Uint8Array, encoding: string | null): Encoding {
    if (encoding != null) string = forceEncoding(b(string), encoding);

    if (
      typeof string === "string" ||
      isValidEncoding(
        Array.from(string, (byte) => String.fromCharCode(byte)).join(""),
        rbObjEncoding(string),
      )
    ) {
      return rbObjEncoding(string);
    }

    throw new WrongEncodingError(
      Array.from(string, (byte) => String.fromCharCode(byte)).join(""),
      rbObjEncoding(string),
    );
  }

  /** @internal */
  private findLinenoOffset(
    compiled: string[],
    sourceLines: string[],
    highlight: string,
    errorLineno: number,
  ): number {
    let firstIndex = errorLineno - 1 - compiled.length + sourceLines.length;
    if (firstIndex < 0) firstIndex = 0;

    let lastIndex = errorLineno - 1;
    if (lastIndex >= sourceLines.length) lastIndex = sourceLines.length - 1;

    for (let lineIndex = lastIndex; lineIndex >= firstIndex; lineIndex--) {
      if (!sourceLines[lineIndex].includes(highlight)) continue;
      return errorLineno - 1 - lineIndex;
    }

    throw new LocationParsingError("Couldn't find code snippet");
  }

  /** @internal */
  private findOffset(
    compiled: string,
    sourceTokens: [string, string][],
    errorColumn: number,
  ): number {
    const tokens = this.offsetSourceTokens(sourceTokens);
    let pos = 0;

    for (let i = 0; i < tokens.length - 1; i++) {
      const [name, str, offset] = tokens[i] as [string, string, number];
      const [, nextStr] = tokens[i + 1];
      let matchedStr = false;

      while (pos < compiled.length) {
        if (matchedStr && nextStr != null && compiled.startsWith(nextStr, pos)) {
          break;
        } else if (compiled.startsWith(str, pos)) {
          matchedStr = true;
          if (name === ":CODE" && pos <= errorColumn && pos + str.length >= errorColumn) {
            return pos - offset;
          }
          pos += str.length;
        } else {
          pos += 1;
        }
      }
    }

    throw new LocationParsingError("Couldn't find code snippet");
  }

  /** @internal */
  private offsetSourceTokens(sourceTokens: [string, string][]): OffsetToken[] {
    let sourceOffset = 0;
    const withOffset: OffsetToken[] = [];
    for (const [name, str] of sourceTokens) {
      if (name === ":CODE" || name === ":PLAIN") withOffset.push([":CODE", str, sourceOffset]);
      if (name === ":TEXT") withOffset.push([":TEXT", str, sourceOffset]);
      sourceOffset += str.length;
    }
    withOffset.push([":EOS", null, sourceOffset]);
    return withOffset;
  }
}
