import {
  float,
  hex,
  some,
  str,
  sym,
  type Case,
  type Pair,
  type Spec,
  type Surface,
} from "./value-spec.js";

export interface Boundary {
  receipt: string;
  note: string;
  trigger(spec: Spec, surface: Surface, indifferent: boolean): boolean;
  replace?(spec: Spec): Spec;
  nondeterministic?: true;
}

const NIL: Spec = { t: "nil" };

const BOM = "\ufeff";

const JULIAN_REFORM = 15821015;

const PLAIN_DATE_YEARS = 271800;

const INTEGER_LIKE = /^(?:0|[1-9]\d*)$/;

const INSTANT_SECONDS = 8_640_000_000_000;

const SYMBOL_HEADER = /A1688[1-9A-F](?:C7..|D[4-8])00/;

const RECURSIVE_TYPES = [3, 4, 5, 6, 7, 8, 10, 11, 12, 14, 17, 18];

const UNSUPPORTED: Partial<Record<Surface, readonly string[]>> = {
  fallback: ["ParityUnserializable"],
  cache: ["ParityUnserializable"],
  coder: ["ParityUnserializable"],
};

function decoded(bytes: string): string {
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(Buffer.from(bytes, "hex"));
}

function isLossy(bytes: string): boolean {
  return !Buffer.from(decoded(bytes)).equals(Buffer.from(bytes, "hex"));
}

function text(spec: Spec): string | null {
  switch (spec.t) {
    case "str":
      return spec.enc === "ASCII-8BIT" ? null : decoded(spec.bytes);
    case "sym":
      return decoded(spec.bytes);
    case "safebuffer":
    case "object":
      return spec.v;
    default:
      return null;
  }
}

function keyText(key: Spec, bareSymbols: boolean): string | null {
  if (key.t === "sym") return `${bareSymbols ? "" : ":"}${decoded(key.bytes)}`;
  if (key.t === "str" && key.enc !== "ASCII-8BIT") {
    return decoded(key.times === undefined ? key.bytes : key.bytes.repeat(Number(key.times)));
  }
  return key.t === "safebuffer" ? key.v : null;
}

function reorders(pairs: Pair[], bareSymbols: boolean): boolean {
  const texts = pairs.map(([key]) => keyText(key, bareSymbols));
  const keys = texts.includes(null) ? texts.slice(0, texts.indexOf(null)) : texts;
  const unique = [...new Set(keys as string[])];
  const object = Object.keys(Object.fromEntries(unique.map((key) => [key, null])));
  return unique.some((key, i) => object[i] !== key);
}

function ordered(pairs: Pair[]): Pair[] {
  return pairs.map(([key, v]): Pair => {
    const name = keyText(key, true);
    if (name === null || !INTEGER_LIKE.test(name)) return [key, v];
    return [(key.t === "sym" ? sym : str)(`key ${name}`), v];
  });
}

function identity(_key: string, v: unknown): unknown {
  const spec = v as Spec | null;
  if (typeof spec !== "object" || spec === null) return v;
  if (spec.t === "float") return { t: "float", v: String(Number(spec.v) + 0) };
  if (spec.t === "duration") return { t: "duration", value: spec.value };
  if (spec.t === "safebuffer") return { t: "str", bytes: hex(spec.v) };
  if (spec.t === "str" || spec.t === "bin") {
    const bytes = spec.bytes.repeat(Number(spec.times ?? 1));
    const binary = spec.t === "bin" || spec.enc === "ASCII-8BIT";
    return {
      t: binary && Buffer.from(bytes, "hex").some((byte) => byte > 0x7f) ? "bin" : "str",
      bytes,
    };
  }
  return v;
}

function repeats(spec: Spec, matches: (spec: Spec) => boolean): boolean[] {
  const members =
    spec.t === "set" ? spec.v : spec.t === "map" || spec.t === "hwia" ? spec.v.map(([k]) => k) : [];
  const seen = new Map<string, boolean>();
  return members.map((member) => {
    const key = JSON.stringify(member, identity);
    const matched = seen.get(key);
    seen.set(key, matched === true || some(member, matches));
    return matched !== undefined && seen.get(key)!;
  });
}

function repeated(
  matches: (spec: Spec) => boolean,
): Required<Pick<Boundary, "trigger" | "replace">> {
  return {
    trigger: (spec) => repeats(spec, matches).includes(true),
    replace: (spec) => {
      const again = repeats(spec, matches);
      const renamed = (member: Spec, i: number) => (again[i] ? str(`repeat ${i}`) : member);
      if (spec.t === "set") return { ...spec, v: spec.v.map(renamed) };
      if (spec.t !== "map" && spec.t !== "hwia") return spec;
      return { ...spec, v: spec.v.map(([k, v], i): Pair => [renamed(k, i), v]) };
    },
  };
}

const isWholeFloat = (spec: Spec): boolean =>
  spec.t === "float" && Number.isInteger(Number(spec.v));

const isAscii = (spec: Spec): boolean => spec.t === "str" && spec.enc === "US-ASCII";

const asUtf8 = (spec: Spec): Spec => (isAscii(spec) ? ({ ...spec, enc: "UTF-8" } as Spec) : spec);

const PROPERTY_TYPES = [
  "nil",
  "bool",
  "int",
  "float",
  "str",
  "bin",
  "bigdecimal",
  "message",
  "sym",
];

export const BOUNDARIES: Boundary[] = [
  {
    receipt: "CONVERGEABLE msgpack-tells-a-symbol-from-colon-text",
    note: "a String that starts with a colon packs as a Symbol, and the empty Symbol has no spelling",
    trigger: (spec) =>
      spec.t === "sym" ? spec.bytes === "" : (text(spec) ?? "").startsWith(":") && spec.t !== "nil",
  },
  {
    receipt: 'PERMANENT docs/porting/strings.md "A String has no encoding tag either"',
    note: "a JS string holds no invalid UTF-8",
    trigger: (spec) =>
      spec.t === "str" && spec.enc !== "ASCII-8BIT"
        ? isLossy(spec.bytes)
        : spec.t === "sym"
          ? isLossy(spec.bytes)
          : spec.t === "packed" && /^A[1-9]/.test(spec.bytes) && isLossy(spec.bytes.slice(2)),
  },
  {
    receipt: 'PERMANENT docs/porting/strings.md "A String has no encoding tag either"',
    note: "the cache coder writes a US-ASCII String's encoding, which a JS string does not carry",
    trigger: (spec, surface) =>
      surface === "coder" && spec.t === "entry" ? isAscii(spec.v) || isAscii(spec.version) : false,
    replace: (spec) =>
      spec.t === "entry" ? { ...spec, v: asUtf8(spec.v), version: asUtf8(spec.version) } : spec,
  },
  {
    receipt: "CONVERGEABLE msgpack-unpacker-strips-a-byte-order-mark",
    note: "the unpacker's TextDecoder drops a leading U+FEFF",
    trigger: (spec) => (text(spec) ?? "").startsWith(BOM),
  },
  {
    receipt: 'PERMANENT packages/msgpack/CLAUDE.md "The unpacker is its own read loop"',
    note: "a map of String keys unpacks as a plain object, which moves integer-like keys first",
    trigger: (spec, surface, indifferent) =>
      spec.t === "map" && !indifferent && reorders(spec.v, surface === "native"),
    replace: (spec) => (spec.t === "map" ? { ...spec, v: ordered(spec.v) } : spec),
  },
  {
    receipt: "CONVERGEABLE hwia-packs-integer-like-keys-out-of-order",
    note: "HashWithIndifferentAccess#toH is a plain object, which moves integer-like keys first",
    trigger: (spec, _surface, indifferent) =>
      (spec.t === "hwia" || (spec.t === "map" && indifferent)) && reorders(spec.v, true),
    replace: (spec) =>
      spec.t === "hwia" || spec.t === "map" ? { ...spec, v: ordered(spec.v) } : spec,
  },
  {
    receipt: "PERMANENT packages/ruby-compat/lib/regexp.ts rbRegToS",
    note: "a JS RegExp has no x flag",
    trigger: (spec) => spec.t === "regexp" && spec.opts.includes("x"),
  },
  {
    receipt: "CONVERGEABLE regexp-to-s-unwraps-a-whole-pattern-option-group",
    note: "Regexp#to_s merges an option group that spans the pattern, and an empty JS source is (?:)",
    trigger: (spec) =>
      spec.t === "regexp" && (spec.source === "" || /^\(\?[mix-]*:/.test(spec.source)),
  },
  {
    receipt: "CONVERGEABLE unserializable-object-error-names-and-inspects-as-rails",
    note: "raise_unserializable prints the class path and inspect",
    trigger: (spec, surface) =>
      spec.t === "object"
        ? surface === "error" ||
          surface === "serializer" ||
          (UNSUPPORTED[surface]?.includes(spec.class) ?? false)
        : spec.t === "ext" && surface !== "native" && surface !== "extensions",
  },
  {
    receipt: "CONVERGEABLE ruby-date-value-is-the-owned-date-class-not-plain-date",
    note: "a Date is a Temporal.PlainDate, with no Julian days before the 1582 reform and a smaller range",
    trigger: (spec) =>
      spec.t === "date" &&
      (Number(spec.y) * 10000 + Number(spec.m) * 100 + Number(spec.d) < JULIAN_REFORM ||
        Math.abs(Number(spec.y)) > PLAIN_DATE_YEARS),
  },
  {
    receipt: "PERMANENT https://tc39.es/proposal-temporal/#sec-temporal-isvalidepochnanoseconds",
    note: "a Temporal.Instant ends at 8.64e12 seconds",
    trigger: (spec) =>
      (spec.t === "time" || spec.t === "twz") && Math.abs(Number(spec.sec)) > INSTANT_SECONDS,
  },
  {
    receipt: "CONVERGEABLE rational-and-complex-have-no-eql",
    note: "equal Rationals and equal Complexes stay two Set members",
    ...repeated(({ t }) => t === "rational" || t === "complex"),
  },
  {
    receipt: "CONVERGEABLE boxed-float-hashes-by-identity",
    note: "equal whole Floats stay two Set members or Hash keys",
    ...repeated(isWholeFloat),
  },
  {
    receipt: "CONVERGEABLE pathname-has-no-eql-or-hash",
    note: "equal Pathnames stay two Set members or Hash keys",
    ...repeated(({ t }) => t === "pathname"),
  },
  {
    receipt: "CONVERGEABLE string-subclass-key-finds-the-equal-string",
    note: "a SafeBuffer and an equal String stay two Set members or Hash keys",
    ...repeated(({ t }) => t === "safebuffer"),
  },
  {
    receipt: "PERMANENT vendor/ruby/v3.3.11/hash.c:405",
    note: "a hash hint collision, seeded per process, sends URI::Generic#coerce to a BigDecimal",
    trigger: (spec) =>
      spec.t === "set" && ["uri", "bigdecimal"].every((type) => some(spec, ({ t }) => t === type)),
    replace: (spec) => (spec.t === "set" ? { t: "array", v: spec.v } : spec),
    nondeterministic: true,
  },
  {
    receipt: "CONVERGEABLE range-new-raises-bad-value-for-range",
    note: "new Range accepts endpoints that <=> cannot compare",
    trigger: (spec) =>
      spec.t === "range" &&
      spec.begin.t !== "nil" &&
      spec.end.t !== "nil" &&
      ([spec.begin, spec.end].some((v) => v.t === "float" && v.v === "NaN") ||
        (spec.begin.t !== spec.end.t &&
          ![spec.begin, spec.end].every(({ t }) => ["int", "float", "rational"].includes(t)))),
    replace: (spec) => (spec.t === "range" ? { t: "array", v: [spec.begin, spec.end] } : spec),
  },
  {
    receipt: "CONVERGEABLE cache-entry-expires-at-unboxes-a-whole-float",
    note: "Entry#expires_at packs a whole number of seconds as an Integer",
    trigger: (spec) =>
      spec.t === "entry" &&
      spec.expiresAt.t === "float" &&
      Number.isInteger(Number(spec.expiresAt.v)),
    replace: (spec) => (spec.t === "entry" ? { ...spec, expiresAt: float("0.5") } : spec),
  },
  {
    receipt: "CONVERGEABLE msgpack-tells-a-symbol-from-colon-text",
    note: "the cache coder writes a Symbol through its String arm",
    trigger: (spec, surface) => surface === "coder" && spec.t === "entry" && spec.v.t === "sym",
    replace: (spec) => (spec.t === "entry" ? { ...spec, v: NIL } : spec),
  },
  {
    receipt: "CONVERGEABLE encryption-forbidden-class-messages-match-rails",
    note: "the payload and header type errors have other messages",
    trigger: (spec, surface) =>
      spec.t === "message"
        ? !["nil", "str", "bin"].includes(spec.p.t) ||
          spec.h.some(([, v]) => !PROPERTY_TYPES.includes(v.t))
        : surface === "encryption" && spec.t === "packed" && spec.bytes === "CC8081A17001",
    replace: (spec) =>
      spec.t === "message"
        ? {
            ...spec,
            p: ["nil", "str", "bin"].includes(spec.p.t) ? spec.p : NIL,
            h: spec.h.filter(([, v]) => PROPERTY_TYPES.includes(v.t)),
          }
        : NIL,
  },
  {
    receipt: "CONVERGEABLE encryption-message-header-keys-are-symbols",
    note: "Properties keys are Symbols in Rails and pack as ext 0; trails packs Strings and reads them",
    trigger: (spec, surface) =>
      spec.t === "message"
        ? spec.h.length > 0 && spec.keys === undefined
        : surface === "encryption" && spec.t === "packed" && SYMBOL_HEADER.test(spec.bytes),
    replace: (spec) => (spec.t === "message" ? { ...spec, keys: "sym" } : NIL),
  },
  {
    receipt: "PERMANENT https://tc39.es/ecma262/#sec-escaperegexppattern",
    note: "a JS RegExp's source escapes a line terminator",
    trigger: (spec) => spec.t === "regexp" && /[\n\r\u2028\u2029]/.test(spec.source),
  },
  {
    receipt: "CONVERGEABLE empty-recursive-ext-raises-no-method-error",
    note: "an empty payload reaches a recursive unpacker as a String, and read on it is a JS TypeError",
    trigger: (spec, surface) =>
      spec.t === "packed" &&
      (surface === "extensions" || surface === "error" || surface === "fallback") &&
      (RECURSIVE_TYPES.some((type) => spec.bytes === `C700${hex(Uint8Array.of(type))}`) ||
        (surface === "fallback" && spec.bytes === "C7007F")),
  },
  {
    receipt: "CONVERGEABLE uri-parse-keeps-an-empty-userinfo",
    note: "an empty userinfo is nil in Ruby",
    trigger: (spec) => spec.t === "uri" && /^[^/?#]*\/\/@/.test(spec.v),
    replace: (spec) => (spec.t === "uri" ? { ...spec, v: spec.v.replace("//@", "//") } : spec),
  },
];

function mapChildren(
  node: Spec,
  fn: (child: Spec, indifferent: boolean) => Spec,
  indifferent: boolean,
): Spec {
  const plain = (child: Spec): Spec => fn(child, false);
  const held = (child: Spec): Spec => fn(child, indifferent);
  switch (node.t) {
    case "array":
      return { ...node, v: node.v.map(held) };
    case "set":
      return { ...node, v: node.v.map(plain) };
    case "map":
      return { ...node, v: node.v.map(([k, v]): Pair => [plain(k), held(v)]) };
    case "hwia":
      return {
        ...node,
        v: node.v.map(([k, v]): Pair => [plain(k), fn(v, true)]),
        ...(node.default && { default: plain(node.default) }),
      };
    case "nest":
      return { ...node, v: held(node.v) };
    case "complex":
      return { ...node, re: plain(node.re), im: plain(node.im) };
    case "duration":
      return {
        ...node,
        value: plain(node.value),
        parts: node.parts.map(([k, v]) => [k, plain(v)]),
      };
    case "range":
      return { ...node, begin: plain(node.begin), end: plain(node.end) };
    case "entry":
      return {
        ...node,
        v: plain(node.v),
        expiresAt: plain(node.expiresAt),
        version: plain(node.version),
      };
    case "message":
      return { ...node, p: plain(node.p), h: node.h.map(([k, v]) => [k, plain(v)]) };
    default:
      return node;
  }
}

export function boundariesOf({ surface, spec }: Case): Boundary[] {
  const found = new Set<Boundary>();
  const visit = (node: Spec, indifferent: boolean): Spec => {
    for (const boundary of BOUNDARIES) {
      if (boundary.trigger(node, surface, indifferent)) found.add(boundary);
    }
    return mapChildren(node, visit, indifferent);
  };
  visit(spec, false);
  return [...found];
}

export function withoutBoundaries({ surface, spec }: Case): Case {
  const reduce = (node: Spec, indifferent: boolean): Spec => {
    for (const { trigger, replace } of BOUNDARIES) {
      if (trigger(node, surface, indifferent)) node = replace ? replace(node) : NIL;
    }
    return mapChildren(node, reduce, indifferent);
  };
  return { surface, spec: reduce(spec, false) };
}
