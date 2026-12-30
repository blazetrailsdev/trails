export type Encoding = "UTF-8" | "US-ASCII" | "ASCII-8BIT";

export type Pair = [Spec, Spec];

export type ObjectClass =
  "ParityFromMsgpackExt" | "ParityJsonCreate" | "ParityUnserializable" | "ParityMissing";

export type NativeSpec =
  | { t: "nil" }
  | { t: "bool"; v: "true" | "false" }
  | { t: "int"; v: string; js?: "bigint" }
  | { t: "float"; v: string }
  | { t: "str"; enc: Encoding; bytes: string; times?: string }
  | { t: "bin"; bytes: string; times?: string }
  | { t: "array"; v: Spec[]; times?: string }
  | { t: "map"; v: Pair[]; times?: string }
  | { t: "nest"; depth: string; v: Spec }
  | { t: "ext"; type: string; bytes: string };

export type ExtSpec =
  | { t: "sym"; bytes: string; times?: string }
  | { t: "bigdecimal"; v: string }
  | { t: "rational"; n: string; d: string }
  | { t: "complex"; re: Spec; im: Spec }
  | {
      t: "datetime";
      y: string;
      m: string;
      d: string;
      h: string;
      mi: string;
      s: string;
      ns: string;
      off: string;
    }
  | { t: "date"; y: string; m: string; d: string }
  | { t: "time"; sec: string; nsec: string; off: string }
  | { t: "twz"; sec: string; nsec: string; zone: string }
  | { t: "timezone"; name: string }
  | { t: "duration"; value: Spec; parts: [string, Spec][] }
  | { t: "range"; begin: Spec; end: Spec; excl: "true" | "false" }
  | { t: "set"; v: Spec[] }
  | { t: "uri"; v: string }
  | { t: "ipaddr"; v: string }
  | { t: "pathname"; v: string }
  | { t: "regexp"; source: string; opts: string }
  | { t: "hwia"; v: Pair[]; default?: Spec; proc?: "true" }
  | { t: "safebuffer"; v: string; safe: "true" | "false" }
  | { t: "object"; class: ObjectClass; v: string };

export type EnvelopeSpec =
  | { t: "packed"; bytes: string }
  | { t: "entry"; v: Spec; expiresAt: Spec; version: Spec; threshold: string }
  | { t: "message"; p: Spec; h: [string, Spec][] }
  | StreamSpec;

export const STREAM_FACTORIES = ["native", "extensions", "fallback", "error", "timestamp"] as const;

export const STREAM_OPTIONS = ["symbolize_keys", "freeze", "allow_unknown_ext"] as const;

export const STREAM_READS = [
  "read",
  "skip",
  "skip_nil",
  "read_array_header",
  "read_map_header",
  "full_unpack",
  "each",
  "reset",
] as const;

export type StreamOp = ["feed", string] | [(typeof STREAM_READS)[number]];

export type StreamSpec = {
  t: "stream";
  factory: (typeof STREAM_FACTORIES)[number];
  opts: (typeof STREAM_OPTIONS)[number][];
  io?: string[];
  ops: StreamOp[];
};

export type Spec = NativeSpec | ExtSpec | EnvelopeSpec;

export const SURFACES = [
  "native",
  "float32",
  "timestamp",
  "extensions",
  "error",
  "fallback",
  "serializer",
  "cache",
  "coder",
  "encryption",
  "stream",
] as const;

export type Surface = (typeof SURFACES)[number];

export interface Case {
  surface: Surface;
  spec: Spec;
}

export function children(spec: Spec): Spec[] {
  switch (spec.t) {
    case "array":
    case "set":
      return spec.v;
    case "map":
      return spec.v.flat();
    case "hwia":
      return spec.default ? [...spec.v.flat(), spec.default] : spec.v.flat();
    case "nest":
      return [spec.v];
    case "complex":
      return [spec.re, spec.im];
    case "duration":
      return [spec.value, ...spec.parts.map(([, v]) => v)];
    case "range":
      return [spec.begin, spec.end];
    case "entry":
      return [spec.v, spec.expiresAt, spec.version];
    case "message":
      return [spec.p, ...spec.h.map(([, v]) => v)];
    default:
      return [];
  }
}

export function some(spec: Spec, fn: (spec: Spec) => boolean): boolean {
  return fn(spec) || children(spec).some((child) => some(child, fn));
}

export function hex(value: string | Uint8Array): string {
  return Buffer.from(value).toString("hex").toUpperCase();
}

export function str(value: string, enc: Encoding = "UTF-8"): Spec {
  return { t: "str", enc, bytes: hex(value) };
}

export function int(value: number | bigint | string): Spec {
  return { t: "int", v: String(value) };
}

export function float(value: string): Spec {
  return { t: "float", v: value };
}

export function sym(value: string): Spec {
  return { t: "sym", bytes: hex(value) };
}
