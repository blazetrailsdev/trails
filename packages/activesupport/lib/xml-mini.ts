import { camelize, singularize, underscore } from "./inflector.js";
import { htmlEscape } from "./core-ext/tse/util.js";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { BigDecimal, toD } from "@blazetrails/ruby-compat/big-decimal";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Date as RubyDate, DateTime, Time as RubyTime } from "@blazetrails/date";
import { Duration } from "./duration.js";
import { utc as dateTimeUtc } from "./core-ext/date-time/calculations.js";
import { rbObjAsString as toS, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { toF, toI } from "./core-ext/string/conversions.js";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { Psych } from "@blazetrails/ruby-compat/psych";
import * as XmlMini_REXML from "./xml-mini/rexml.js";
import { ActiveSupport } from "./namespaces.js";
import * as XmlMini from "./xml-mini.js";

export const FileLike = {
  /** @internal */
  _originalFilename: undefined as string | undefined,
  /** @internal */
  _contentType: undefined as string | undefined,

  set originalFilename(value: string | undefined) {
    this._originalFilename = value;
  },

  set contentType(value: string | undefined) {
    this._contentType = value;
  },

  get originalFilename(): string {
    return this._originalFilename ?? "untitled";
  },

  get contentType(): string {
    return this._contentType ?? "application/octet-stream";
  },
};

export interface XmlMiniBackend {
  parse(data: string | StringIO | null | undefined): Record<string, unknown>;
}

export type XmlMiniBackendName = XmlMiniBackend | string;

const DEFAULT_ENCODINGS: Record<string, string> = {
  binary: "base64",
};

const FORMATTING: Record<string, { call(value: unknown): string }["call"]> = {
  symbol: (value) => {
    const s = String(value);
    return s.startsWith(":") ? s.slice(1) : s;
  },
  date: (value) => (value instanceof Temporal.PlainDate ? value.toString() : String(value)),
  time: (value) => (value instanceof Temporal.PlainTime ? value.toString() : String(value)),
  dateTime: formatDateTime,
  duration: (value) => (value instanceof Temporal.Duration ? value.toString() : String(value)),
  binary(binary: string | Uint8Array) {
    return Base64.encode64(binary);
  },
};

function formatDateTime(value: unknown): string {
  // boundary: legacy JS Date values serialize as ISO 8601 dateTime.
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  if (typeof (value as { xmlschema?: unknown })?.xmlschema === "function") {
    return (value as { xmlschema(): string }).xmlschema();
  }
  if (value instanceof Temporal.ZonedDateTime) {
    return value.toString({ timeZoneName: "never" });
  }
  if (value instanceof Temporal.Instant || value instanceof Temporal.PlainDateTime) {
    return value.toString();
  }
  return String(value);
}

export const PARSING: Record<
  string,
  (value: unknown, entity?: Record<string, string | undefined>) => unknown
> = {
  symbol: (symbol) => {
    const s = String(symbol);
    return s.startsWith(":") ? s : `:${s}`;
  },
  date: (date) => RubyDate.strptime(strip(toS(date)), "%Y-%m-%d"),
  datetime: (time) => {
    try {
      return RubyTime.xmlschema(time as string).getutc();
    } catch {
      return dateTimeUtc(DateTime.parse(time as string));
    }
  },
  duration: (duration) => Duration.parse(String(duration)),
  integer: (integer) => toI(String(integer)),
  float: (float) => toF(String(float)),
  decimal: (number) => {
    if (typeof number === "string") {
      return toD(number);
    }
    if (typeof number === "number" && !Number.isInteger(number)) {
      return new BigDecimal(number, 0);
    }
    return new BigDecimal(number as string | number | bigint);
  },
  boolean: (boolean) => ["1", "true"].includes(String(boolean).trim()),
  string: (string) => toS(string),
  yaml: (yaml) => {
    try {
      return Psych.load(yaml as string);
    } catch {
      return yaml;
    }
  },
  base64Binary: (bin) => Base64.decode64(String(bin)),
  hexBinary: (bin) => _parseHexBinary(String(bin)),
  binary: (bin, entity) => _parseBinary(String(bin), entity ?? {}),
  file: (file, entity) => _parseFile(String(file), entity ?? {}),
};

Object.assign(PARSING, {
  double: PARSING["float"],
  dateTime: PARSING["datetime"],
});

/** @internal */
let _depth = 100;

export function depth(): number {
  return _depth;
}

export function setDepth(value: number): void {
  _depth = value;
}

/** @internal */
let _backend: XmlMiniBackend | null | undefined;

export function parse(
  data: string | Uint8Array | StringIO | null | undefined,
): Record<string, unknown> {
  return backend()!.parse(data instanceof Uint8Array ? new TextDecoder().decode(data) : data);
}

export function backend(): XmlMiniBackend | null | undefined {
  return currentThreadBackend() ?? _backend;
}

export async function setBackend(name: XmlMiniBackendName | null | undefined): Promise<void> {
  const backend = name != null ? await castBackendNameToModule(name) : name;
  if (currentThreadBackend() != null) await setCurrentThreadBackend(backend);
  _backend = backend;
}

export async function withBackend<T>(
  name: XmlMiniBackendName | null | undefined,
  fn: () => T | Promise<T>,
): Promise<T> {
  const oldBackend = currentThreadBackend();
  try {
    await setCurrentThreadBackend(name != null ? await castBackendNameToModule(name) : name);
    return await fn();
  } finally {
    await setCurrentThreadBackend(oldBackend);
  }
}

export interface XmlBuilder {
  /** @noRailsEquivalent PERMANENT */
  tagBang(name: string, content?: unknown, attributes?: Record<string, string>): void;
  /** @noRailsEquivalent PERMANENT */
  openTag(name: string, attributes?: Record<string, string>): void;
  /** @noRailsEquivalent PERMANENT */
  closeTag(name: string): void;
  /** @noRailsEquivalent PERMANENT */
  instructBang(): void;
  target(): string;
}

export interface XmlTypeInfo {
  types: Record<string, string | undefined>;
  nested: Record<string, XmlTypeInfo>;
}

export interface RenameKeyOptions {
  dasherize?: boolean;
  camelize?: boolean | "lower" | "upper";
}

export interface ToTagOptions extends RenameKeyOptions {
  builder: XmlBuilder;
  type?: string;
  typeInfo?: XmlTypeInfo;
  underscoreKeys?: boolean;
  skipTypes?: boolean | number;
  encoding?: string;
  children?: string;
  root?: unknown;
  skipInstruct?: boolean;
}

function inferTypeName(value: unknown): string | undefined {
  if (value == null) return undefined;
  switch (typeof value) {
    case "boolean":
      return "boolean";
    case "bigint":
      return "integer";
    case "number":
      return Number.isInteger(value) ? "integer" : "float";
    case "string":
      return value.startsWith(":") ? "symbol" : undefined;
  }
  if (value instanceof BigDecimal) return "decimal";
  // boundary: a JS Date maps to the XML `dateTime` type.
  if (value instanceof Date) return "dateTime";
  if (value instanceof Temporal.PlainDate) return "date";
  if (value instanceof Temporal.PlainTime) return "time";
  if (value instanceof Temporal.Duration) return "duration";
  if (
    value instanceof Temporal.Instant ||
    value instanceof Temporal.PlainDateTime ||
    value instanceof Temporal.ZonedDateTime ||
    typeof (value as { xmlschema?: unknown }).xmlschema === "function"
  ) {
    return "dateTime";
  }
  return rbModName(rbObjClass(value)) ?? undefined;
}

function tagKey(key: unknown, options: ToTagOptions): string {
  const name = String(key);
  return options.underscoreKeys ? underscore(name) : name;
}

function isHash(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export interface ToXmlOptions extends Omit<ToTagOptions, "builder"> {
  indent?: number;
  root?: string;
  builder?: XmlBuilder;
  skipInstruct?: boolean;
}

/** @missingRailsCall call — PERMANENT */
export function toTag(key: unknown, value: unknown, options: ToTagOptions): void {
  const { builder } = options;
  const explicitType = options.type;
  const merged: ToTagOptions = { ...options, type: undefined, root: key, skipInstruct: true };

  if (typeof value === "function") {
    if (value.length === 1) value(merged);
    else value(merged, singularize(String(key)));
    return;
  }
  if (
    value != null &&
    "toXml" in Object(value) &&
    typeof (value as { toXml?: unknown }).toXml === "function"
  ) {
    (value as { toXml(o: ToTagOptions): void }).toXml(merged);
    return;
  }
  if (Array.isArray(value)) {
    emitArray(key, value, merged);
    return;
  }
  if (isHash(value)) {
    emitHash(key, value, merged);
    return;
  }

  let typeName = explicitType ?? inferTypeName(value);
  if (typeName === "datetime") typeName = "dateTime";

  key = renameKey(tagKey(key, options), options);
  const attributes: Record<string, string> = {};
  if (!(options.skipTypes || typeName == null)) attributes.type = typeName;
  if (value == null) attributes.nil = "true";
  const encoding = options.encoding ?? (typeName ? DEFAULT_ENCODINGS[typeName] : undefined);
  if (encoding) attributes.encoding = encoding;

  const formatter = typeName ? FORMATTING[typeName] : undefined;
  const formattedValue = value == null ? undefined : formatter ? formatter(value) : String(value);
  builder.tagBang(key as string, formattedValue, attributes);
}

function emitArray(key: unknown, values: unknown[], options: ToTagOptions): void {
  const root = renameKey(tagKey(key, options), options);
  const attributes: Record<string, string> = options.skipTypes ? {} : { type: "array" };
  if (values.length === 0) {
    options.builder.tagBang(root, undefined, attributes);
    return;
  }
  options.builder.openTag(root, attributes);
  const children = options.children ?? singularize(root);
  for (const item of values) {
    toTag(children, item, { ...options, type: undefined, children: undefined, root: children });
  }
  options.builder.closeTag(root);
}

function emitHash(key: unknown, hash: Record<string, unknown>, options: ToTagOptions): void {
  const root = renameKey(tagKey(key, options), options);
  const info = options.typeInfo;
  options.builder.openTag(root, {});
  for (const [k, v] of Object.entries(hash)) {
    toTag(k, v, { ...options, type: info?.types[k], typeInfo: info?.nested[k], root: k });
  }
  options.builder.closeTag(root);
}

export function renameKey(key: string, options: RenameKeyOptions = {}): string {
  const { camelize: camelizeOpt } = options;
  const dasherize = options.dasherize === undefined || options.dasherize;
  let result = key;
  if (camelizeOpt) {
    result = camelizeOpt === true ? camelize(result) : camelize(result, camelizeOpt);
  }
  if (dasherize) {
    result = _dasherize(result);
  }
  return result;
}

/** @internal */
export function _dasherize(key: string): string {
  const match = key.trim().match(/^(_*)([\s\S]*?)(_*)$/);
  if (!match) return key;
  const [, left, middle, right] = match;
  return `${left}${middle.replace(/[_ ]/g, "-")}${right}`;
}

/** @internal */
export function _parseBinary(
  bin: string,
  entity: Record<string, string | undefined>,
): string | Uint8Array {
  switch (entity["encoding"]) {
    case "base64":
      return Base64.decode64(bin);
    case "hex":
    case "hexBinary":
      return _parseHexBinary(bin);
    default:
      return bin;
  }
}

/** @internal */
export function _parseFile(
  file: string,
  entity: Record<string, string | undefined>,
): StringIO<Uint8Array> & typeof FileLike {
  const f = new StringIO(Base64.decode64(file));
  Object.defineProperties(f, Object.getOwnPropertyDescriptors(FileLike));
  const fileLike = f as StringIO<Uint8Array> & typeof FileLike;
  fileLike.originalFilename = entity["name"];
  fileLike.contentType = entity["content_type"];
  return fileLike;
}

/** @internal */
export function _parseHexBinary(bin: string): string {
  return Buffer.from(bin, "hex").toString("binary");
}

/** @internal */
export function currentThreadBackend(): XmlMiniBackend | null | undefined {
  return IsolatedExecutionState.get("xml_mini_backend");
}

/** @internal */
export async function setCurrentThreadBackend(
  name: XmlMiniBackendName | null | undefined,
): Promise<void> {
  IsolatedExecutionState.set(
    "xml_mini_backend",
    name != null ? await castBackendNameToModule(name) : name,
  );
}

const XML_MINI_BACKENDS: Record<string, (() => Promise<unknown>) | string> = {
  jdom: "JRuby is required to use the JDOM backend for XmlMini",
  libxml: () => import("./xml-mini/libxml.js"),
  libxmlsax: () => import("./xml-mini/libxmlsax.js"),
  nokogiri: () => import("./xml-mini/nokogiri.js"),
  nokogirisax: () => import("./xml-mini/nokogirisax.js"),
  rexml: () => import("./xml-mini/rexml.js"),
};

/** @internal */
export async function castBackendNameToModule(name: XmlMiniBackendName): Promise<XmlMiniBackend> {
  if (typeof name !== "string") {
    return name;
  } else {
    const backend = XML_MINI_BACKENDS[name.toLowerCase()];
    if (typeof backend === "function") {
      return (await backend()) as XmlMiniBackend;
    }
    throw new LoadError(
      backend ?? `cannot load such file -- active_support/xml_mini/${name.toLowerCase()}`,
    );
  }
}

function attributeString(attributes: Record<string, string>): string {
  return Object.entries(attributes)
    .map(([k, v]) => ` ${k}="${htmlEscape(v).toString()}"`)
    .join("");
}

/** @noRailsEquivalent PERMANENT */
export class XmlStringBuilder implements XmlBuilder {
  private buffer = "";

  /** @noRailsEquivalent PERMANENT */
  tagBang(name: string, content?: unknown, attributes: Record<string, string> = {}): void {
    const attrs = attributeString(attributes);
    if (content == null) {
      this.buffer += `<${name}${attrs}/>`;
    } else {
      this.buffer += `<${name}${attrs}>${htmlEscape(String(content)).toString()}</${name}>`;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  openTag(name: string, attributes: Record<string, string> = {}): void {
    this.buffer += `<${name}${attributeString(attributes)}>`;
  }

  /** @noRailsEquivalent PERMANENT */
  closeTag(name: string): void {
    this.buffer += `</${name}>`;
  }

  /** @noRailsEquivalent PERMANENT */
  instructBang(): void {
    this.buffer = `<?xml version="1.0" encoding="UTF-8"?>` + this.buffer;
  }

  target(): string {
    return this.buffer;
  }
}

/** @noRailsEquivalent PERMANENT */
export class IndentedXmlStringBuilder implements XmlBuilder {
  private buffer = "";
  private depth = 0;

  constructor(
    private readonly baseIndent = "",
    private readonly indentWidth = 2,
  ) {}

  private indent(): string {
    return this.baseIndent + " ".repeat(this.indentWidth).repeat(this.depth);
  }

  private newline(): string {
    return this.indentWidth === 0 ? "" : "\n";
  }

  /** @noRailsEquivalent PERMANENT */
  tagBang(name: string, content?: unknown, attributes: Record<string, string> = {}): void {
    const attrs = attributeString(attributes);
    this.buffer +=
      content == null
        ? `${this.indent()}<${name}${attrs}/>${this.newline()}`
        : `${this.indent()}<${name}${attrs}>${htmlEscape(String(content)).toString()}</${name}>${this.newline()}`;
  }

  /** @noRailsEquivalent PERMANENT */
  openTag(name: string, attributes: Record<string, string> = {}): void {
    this.buffer += `${this.indent()}<${name}${attributeString(attributes)}>${this.newline()}`;
    this.depth += 1;
  }

  /** @noRailsEquivalent PERMANENT */
  closeTag(name: string): void {
    this.depth -= 1;
    this.buffer += `${this.indent()}</${name}>${this.newline()}`;
  }

  /** @noRailsEquivalent PERMANENT */
  instructBang(): void {
    this.buffer =
      `${this.baseIndent}<?xml version="1.0" encoding="UTF-8"?>${this.newline()}` + this.buffer;
  }

  target(): string {
    return this.buffer;
  }
}

_backend = XmlMini_REXML;

ActiveSupport.XmlMini = XmlMini;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => XmlMini, null, "ActiveSupport::XmlMini"],
  [() => FileLike, null, "ActiveSupport::XmlMini::FileLike"],
]);
