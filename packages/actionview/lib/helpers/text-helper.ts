import {
  I18n,
  SafeBuffer,
  htmlEscape,
  htmlEscapeOnce,
  htmlSafe,
  isBlank,
  pluralize as inflectorPluralize,
  truncate as stringTruncate,
  Concern,
  extend,
} from "@blazetrails/activesupport";
import { OutputBuffer } from "../buffers.js";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { regexpEscape, rbRegToS } from "@blazetrails/ruby-compat/regexp";
import {
  include,
  included,
  defineModule,
  isModuleIncluded,
} from "@blazetrails/ruby-compat/include";
import { TagHelper, contentTag, type TagHelperHost } from "./tag-helper.js";
import { SanitizeHelper, sanitize } from "./sanitize-helper.js";
import { OutputSafetyHelper, raw } from "./output-safety-helper.js";

export interface TextHelperHost {
  outputBuffer: OutputBuffer;
  /** @internal */
  _cycles?: Record<string, Cycle>;
}

export interface TruncateOptions {
  length?: number;
  omission?: string;
  separator?: string | RegExp;
  escape?: boolean;
}

export function truncate(
  text: string | SafeBuffer | null | undefined,
  options: TruncateOptions = {},
  block?: () => unknown,
): SafeBuffer | null {
  if (text === null || text === undefined) return null;

  const textStr = text instanceof SafeBuffer ? text.toString() : text;
  const length = fetch<number>(options as Record<string, unknown>, "length", 30);
  const truncated = stringTruncate(textStr, length, options);

  let content: SafeBuffer = options.escape === false ? htmlSafe(truncated) : htmlEscape(truncated);

  if (block && textStr.length > length) {
    const extra = block();
    const extraStr =
      extra instanceof SafeBuffer && extra.htmlSafe
        ? extra.toString()
        : htmlEscape(
            extra instanceof SafeBuffer ? extra.toString() : String(extra ?? ""),
          ).toString();
    content = htmlSafe(content.toString() + extraStr);
  }

  return content;
}

export interface PluralizeOptions {
  plural?: string | null;
  locale?: string;
}

export function pluralize(
  count: number | string | null | undefined,
  singular: string,
  pluralArg: string | null = null,
  { plural = pluralArg, locale = String(I18n.locale()) }: PluralizeOptions = {},
): string {
  const word =
    count === 1 || /^1(\.0+)?$/.test(String(count ?? ""))
      ? singular
      : (plural ?? inflectorPluralize(singular, locale));

  return `${count ?? 0} ${word}`;
}

export interface HighlightOptions {
  highlighter?: string | SafeBuffer;
  sanitize?: boolean;
}

export function highlight(
  this: TagHelperHost,
  text: string | SafeBuffer | null | undefined,
  phrases: string | RegExp | Array<string | RegExp> | null | undefined,
  options: HighlightOptions = {},
  block?: (match: string) => string,
): SafeBuffer {
  if (options.sanitize !== false) text = sanitize.call(this, text == null ? text : String(text));

  if (isBlank(text) || isBlank(phrases)) {
    return htmlSafe(text == null ? "" : String(text));
  }
  const patterns = (Array.isArray(phrases) ? phrases : [phrases!]).map((phrase) =>
    phrase instanceof RegExp ? rbRegToS(phrase) : regexpEscape(String(phrase)),
  );
  const pattern = `(${patterns.join("|")})`;
  const patternAfterTag = `(?!^)${pattern}`;
  const highlighter = block
    ? undefined
    : Object.hasOwn(options, "highlighter")
      ? options.highlighter
      : "<mark>\\1</mark>";

  return htmlSafe(
    (String(text).match(/<[^>]*|[^<]+/g) ?? [])
      .map((segment, index) => {
        if (!segment.startsWith("<")) {
          const segmentPattern = new RegExp(index > 0 ? patternAfterTag : pattern, "gi");

          if (block) {
            segment = segment.replace(segmentPattern, (match) => block(match));
          } else {
            segment = segment.replace(segmentPattern, (...args: unknown[]) => {
              const match = args.slice(0, args.length - (typeof args.at(-1) === "object" ? 3 : 2));
              return highlighter!
                .toString()
                .replace(/\\(\d)/g, (_m, n: string) =>
                  htmlEscapeOnce(match[Number(n)] ?? null).toString(),
                );
            });
          }
        }
        return segment;
      })
      .join(""),
  );
}

export interface ExcerptOptions {
  radius?: number;
  omission?: string;
  separator?: string | null;
}

export function excerpt(
  text: string | null | undefined,
  phrase: string | RegExp | null | undefined,
  options: ExcerptOptions = {},
): string | null {
  if (text == null || phrase == null) return null;

  const separator = options.separator ?? "";
  const regex = phrase instanceof RegExp ? phrase : new RegExp(regexpEscape(String(phrase)), "i");

  const match = text.match(regex);
  if (!match) return null;
  let matchedPhrase: string = match[0];

  if (separator !== "") {
    for (const value of text.split(separator)) {
      if (regex.test(value)) {
        matchedPhrase = value;
        break;
      }
    }
  }

  const idx = text.indexOf(matchedPhrase);
  const firstPart = text.slice(0, idx);
  const secondPart = text.slice(idx + matchedPhrase.length);

  const [prefix, first] = cutExcerptPart("first", firstPart, separator, options);
  const [postfix, second] = cutExcerptPart("second", secondPart, separator, options);

  const affix = [
    first,
    first !== "" ? separator : "",
    matchedPhrase,
    second !== "" ? separator : "",
    second,
  ]
    .join("")
    .trim();

  return [prefix, affix, postfix].join("");
}

/** @internal */
function cutExcerptPart(
  partPosition: "first" | "second",
  part: string | null,
  separator: string,
  options: ExcerptOptions,
): [string, string] {
  if (part == null) return ["", ""];

  const radius = options.radius ?? 100;
  const omission = options.omission ?? "...";

  let tokens: string[];
  if (separator !== "") {
    tokens = part.split(separator).filter((t) => t !== "");
  } else {
    tokens = Array.from(part);
  }

  const affix = tokens.length > radius ? omission : "";
  const sliced =
    partPosition === "first"
      ? tokens.slice(Math.max(0, tokens.length - radius))
      : tokens.slice(0, radius);

  const joined = separator !== "" ? sliced.join(separator) : sliced.join("");
  return [affix, joined];
}

export interface WordWrapOptions {
  lineWidth?: number;
  breakSequence?: string;
}

export function wordWrap(text: string | SafeBuffer, options: WordWrapOptions = {}): string {
  const textStr = text instanceof SafeBuffer ? text.toString() : text;
  if (textStr.length === 0) return "";
  const lineWidth = options.lineWidth ?? 80;
  const breakSequence = options.breakSequence ?? "\n";

  const pattern = new RegExp(`(.{1,${lineWidth}})(?:[^\\S\\n]+\\n?|\\n*$|\\n)|\\n`, "g");

  const replaced = textStr.replace(pattern, (_match, group1: string | undefined) =>
    group1 === undefined ? breakSequence : group1 + breakSequence,
  );
  return chomp(replaced, breakSequence);
}

export interface SimpleFormatOptions {
  sanitize?: boolean;
  sanitizeOptions?: Record<string, unknown>;
  wrapperTag?: string;
}

export function simpleFormat(
  this: TagHelperHost,
  text: string | SafeBuffer | null | undefined,
  htmlOptions: Record<string, unknown> = {},
  options: SimpleFormatOptions = {},
): SafeBuffer {
  const wrapperTag = options.wrapperTag ?? "p";

  let working: string;
  if (options.sanitize !== false) {
    working = sanitize
      .call(this, text == null ? "" : String(text), options.sanitizeOptions ?? {})!
      .toString();
  } else {
    working = text == null ? "" : String(text);
  }

  const paragraphs = splitParagraphs(working);

  if (paragraphs.length === 0) {
    return contentTag.call(this, wrapperTag, null, htmlOptions);
  }

  const wrapped = paragraphs.map((paragraph) =>
    contentTag.call(this, wrapperTag, raw(paragraph), htmlOptions).toString(),
  );
  return htmlSafe(wrapped.join("\n\n"));
}

export function concat(this: TextHelperHost, string: unknown): OutputBuffer {
  this.outputBuffer.append(string);
  return this.outputBuffer;
}

export function safeConcat(this: TextHelperHost, string: unknown): OutputBuffer {
  this.outputBuffer.safeAppend(string);
  return this.outputBuffer;
}

export class Cycle {
  readonly values: unknown[];
  private _index = 0;

  constructor(firstValue: unknown, ...rest: unknown[]) {
    if (arguments.length === 0) {
      throw new TypeError("wrong number of arguments (given 0, expected 1+)");
    }
    this.values = [firstValue, ...rest];
  }

  reset(): void {
    this._index = 0;
  }

  currentValue(): string {
    return String(this.values[this._previousIndex()] ?? "");
  }

  toString(): string {
    const value = String(this.values[this._index] ?? "");
    this._index = this._nextIndex();
    return value;
  }

  /** @internal */
  private _nextIndex(): number {
    return this._stepIndex(1);
  }

  /** @internal */
  private _previousIndex(): number {
    return this._stepIndex(-1);
  }

  /** @internal */
  private _stepIndex(n: number): number {
    const size = this.values.length;
    return (((this._index + n) % size) + size) % size;
  }
}

export interface CycleOptions {
  name?: string;
}

function isCycleOptions(value: unknown): value is CycleOptions {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Cycle) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

export function cycle(this: TextHelperHost, firstValue: unknown, ...rest: unknown[]): string {
  if (arguments.length === 0) {
    throw new TypeError("wrong number of arguments (given 0, expected 1+)");
  }
  let options: CycleOptions = {};
  if (rest.length > 0 && isCycleOptions(rest[rest.length - 1])) {
    options = rest.pop() as CycleOptions;
  }
  const name = options.name ?? "default";

  const values = Array.isArray(firstValue) ? [...firstValue, ...rest] : [firstValue, ...rest];

  let existing = getCycle(this, name);
  if (!existing || !valuesEqual(existing.values, values)) {
    existing = setCycle(this, name, new Cycle(values[0], ...values.slice(1)));
  }
  return existing.toString();
}

export function currentCycle(this: TextHelperHost, name = "default"): string | undefined {
  const c = getCycle(this, name);
  return c ? c.currentValue() : undefined;
}

export function resetCycle(this: TextHelperHost, name = "default"): void {
  const c = getCycle(this, name);
  if (c) c.reset();
}

/** @internal */
function getCycle(host: TextHelperHost, name: string): Cycle | undefined {
  const cycles = host._cycles;
  if (!cycles || !Object.hasOwn(cycles, name)) return undefined;
  return cycles[name];
}

/** @internal */
function setCycle(host: TextHelperHost, name: string, cycle: Cycle): Cycle {
  host._cycles ??= Object.create(null) as Record<string, Cycle>;
  host._cycles[name] = cycle;
  return cycle;
}

/** @internal */
function valuesEqual(a: unknown[], b: unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** @internal */
function splitParagraphs(text: string): string[] {
  if (isBlank(text)) return [];
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\n+/)
    .map((t) => t.replace(/([^\n]\n)(?=[^\n])/g, "$1<br />"));
}

export const TextHelper = defineModule({
  concat,
  safeConcat,
  truncate,
  highlight,
  excerpt,
  pluralize,
  wordWrap,
  simpleFormat,
  cycle,
  currentCycle,
  resetCycle,
});

extend(TextHelper, Concern);
Object.defineProperty(TextHelper, "_includers", {
  /**
   * The prototypes that copied this module's members, so a reopen after
   * `ActionView::Base` includes `Helpers` (rails_autolink's
   * `rails_autolink/helpers.rb`) reaches them, as `rb_include_module`
   * (vendor/ruby/v3.3.11/class.c:1179) shares one method table. CLAUDE.md,
   * "A Ruby module is a JS object or a JS class".
   *
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  value: new Set<WeakRef<object>>(),
});
Object.defineProperty(TextHelper, included, {
  value(base: unknown): void {
    if (typeof base !== "function" || Object.hasOwn(base, "_dependencies")) return;
    const superclass = Object.getPrototypeOf(base) as { prototype?: object };
    if (superclass.prototype !== undefined && isModuleIncluded(superclass, TextHelper)) return;
    (TextHelper as typeof TextHelper & { _includers: Set<WeakRef<object>> })._includers.add(
      new WeakRef(base.prototype as object),
    );
  },
});
include(TextHelper, SanitizeHelper);
include(TextHelper, TagHelper);
include(TextHelper, OutputSafetyHelper);
