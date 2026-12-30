import {
  hex,
  int,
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

const JULIAN_REFORM = 15821015;

const PLAIN_DATE_YEARS = 271800;

const PLAIN_DATE_DAYS = 97_000_000;

const INTEGER_LIKE = /^(?:0|[1-9]\d*)$/;

const ONIGMO_ONLY = [
  /\(\?[mix-]*[)adu]/,
  /\(\?[>#~('&@RP]/,
  /\(\?<(?![=!])(?!\p{ID_Start}\p{ID_Continue}*>)/u,
  /[*+?}][*+{]/,
  /(?:(?<!\\)[$^]|\\[bB])[*+?{]/,
  /\\x(?![0-9a-fA-F])/,
  /\\[CM](?!-)/,
  /\\[1-9]/,
  /\{,/,
  /\[\^?\]/,
  /\[(?:\\[^]|[^\]\\])*(?:\[|&&)/,

  /\\(?:[AGHKRXZghzkpP]|[^\0-\x7f])/,
];

const INSTANT_SECONDS = 8_640_000_000_000;

function decoded(bytes: string): string {
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(Buffer.from(bytes, "hex"));
}

function isLossy(bytes: string): boolean {
  return !Buffer.from(decoded(bytes)).equals(Buffer.from(bytes, "hex"));
}

function keyText(key: Spec, bareSymbols: boolean): string | null {
  if (key.t === "sym") return bareSymbols ? decoded(key.bytes) : null;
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

const isAscii = (spec: Spec): boolean => spec.t === "str" && spec.enc === "US-ASCII";

const asUtf8 = (spec: Spec): Spec => (isAscii(spec) ? ({ ...spec, enc: "UTF-8" } as Spec) : spec);

const DIRECTORY_SET: Spec = { t: "set", v: [] };

export function scan(bytes: Uint8Array, unregistered = false): Spec[] {
  const buffer = Buffer.from(bytes);
  const found: Spec[] = [];
  let at = 0;
  const take = (length: number): Buffer => {
    if (at + length > buffer.length) throw new RangeError("end of payload");
    return buffer.subarray(at, (at += length));
  };
  const size = (width: number): number => take(width).readUIntBE(0, width);
  const note = (spec: Spec): Spec => {
    found.push(spec);
    return spec;
  };
  const text = (length: number): Spec => note({ t: "str", enc: "UTF-8", bytes: hex(take(length)) });
  const rational = (): void => {
    const numerator = value();
    if (numerator.t !== "int" || numerator.v !== "0") value();
  };
  const members = (count: number): Spec => {
    for (let i = 0; i < count; i++) value();
    return NIL;
  };
  const seconds = (spec: Spec): number =>
    spec.t === "int" || spec.t === "float" ? Number(spec.v) : 0;
  const pairs = (count: number): Spec => {
    const v: Pair[] = [];
    note({ t: "map", v });
    for (let i = 0; i < count; i++) {
      const key = value();
      if (key.t === "bin") note({ t: "sym", bytes: key.bytes });
      v.push([key, NIL]);
      value();
    }
    return NIL;
  };
  const ext = (length: number): Spec => {
    const type = take(1).readInt8(0);
    if ([3, 4, 5, 6, 7, 8, 10, 11, 12, 14, 17, 18, 127].includes(type)) {
      if (unregistered) {
        take(length);
        return NIL;
      }
      const start = found.length;
      const first = value();
      if (type === 6 && Math.abs(seconds(first)) > PLAIN_DATE_DAYS) {
        note({ t: "date", y: String(PLAIN_DATE_YEARS + 1), m: "1", d: "1" });
      }
      if (type === 7 || type === 8) {
        const sec = seconds(first) + seconds(value()) / 1e9;
        note({ t: "time", sec: String(sec), nsec: "0", off: "0" });
        note({ t: "time", sec: "0", nsec: "0", off: String(seconds(value())) });
        const zone = type === 8 ? value() : NIL;
        if (zone.t === "str") {
          note({ t: "twz", sec: "0", nsec: "0", zone: decoded(zone.bytes) });
        }
      }
      if (type === 3 && !(first.t === "int" && first.v === "0")) value();
      if (type === 5) {
        members(3);
        rational();
        rational();
      }
      if (type === 12 && first.t === "pathname") note(DIRECTORY_SET);
      if (type === 18 && first.t === "bool") value();

      members({ 4: 1, 10: 1, 11: 2, 127: 2 }[type] ?? 0);
      if (type === 10 && found.slice(start).some(({ t }) => t === "pathname")) note(DIRECTORY_SET);
      return found[start] ?? NIL;
    }
    if (![-1, 0, 1, 2, 9, 13, 15, 16].includes(type)) {
      return note({ t: "sym", bytes: hex(buffer.subarray(at)) });
    }
    const body = take(length);
    if (type === 0) return note({ t: "sym", bytes: hex(body) });
    if (type === 9) note({ t: "timezone", name: decoded(hex(body)) });
    if (type === 16) note({ t: "regexp", source: decoded(hex(body)), opts: "" });
    if (type === 9 || type === 13 || type === 15 || type === 2 || type === 16) {
      note({ t: "str", enc: "UTF-8", bytes: hex(body) });
    }
    return type === 15 ? note({ t: "pathname", v: "" }) : NIL;
  };
  const value = (): Spec => {
    const head = take(1)[0];
    if (head < 0x80) return int(head);
    if (head < 0x90) return pairs(head & 0x0f);
    if (head < 0xa0) return members(head & 0x0f);
    if (head < 0xc0) return text(head & 0x1f);
    if (head >= 0xe0) return int(head - 0x100);
    switch (head) {
      case 0xc2:
        return { t: "bool", v: "false" };
      case 0xc4:
      case 0xc5:
      case 0xc6:
        return { t: "bin", bytes: hex(take(size(1 << (head - 0xc4)))) };
      case 0xc7:
      case 0xc8:
      case 0xc9:
        return ext(size(1 << (head - 0xc7)));
      case 0xca:
        return { t: "float", v: String(take(4).readFloatBE()) };
      case 0xcb: {
        const bits = take(8).readBigUInt64BE();
        const [exponent, fraction] = [(bits >> 52n) & 0x7ffn, bits & ((1n << 52n) - 1n)];
        if (exponent === 0x7ffn && fraction !== 0n && fraction >> 51n === 0n) {
          note({ t: "float", v: "SNaN" });
        }
        return { t: "float", v: String(buffer.readDoubleBE(at - 8)) };
      }
      case 0xcc:
      case 0xcd:
      case 0xce:
        return int(size(1 << (head - 0xcc)));
      case 0xcf:
        return int(take(8).readBigUInt64BE());
      case 0xd0:
        return int(take(1).readInt8());
      case 0xd1:
        return int(take(2).readInt16BE());
      case 0xd2:
        return int(take(4).readInt32BE());
      case 0xd3:
        return int(take(8).readBigInt64BE());
      case 0xd4:
      case 0xd5:
      case 0xd6:
      case 0xd7:
      case 0xd8:
        return ext(1 << (head - 0xd4));
      case 0xd9:
      case 0xda:
      case 0xdb:
        return text(size(1 << (head - 0xd9)));
      case 0xdc:
      case 0xdd:
        return members(size(head === 0xdc ? 2 : 4));
      case 0xde:
      case 0xdf:
        return pairs(size(head === 0xde ? 2 : 4));
      default:
        return NIL;
    }
  };
  try {
    while (at < buffer.length) value();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  return found;
}

function scanned(node: Spec): Spec[] {
  if (node.t === "packed") return scan(Buffer.from(node.bytes, "hex"));
  if (node.t !== "stream") return [];
  const unregistered = node.factory === "native" || node.factory === "timestamp";
  if (node.io) {
    const bytes = Buffer.from(node.io.join(""), "hex");
    if (node.ops.length < 2) return scan(bytes, unregistered);
    return Array.from(bytes, (_byte, at) => scan(bytes.subarray(at), unregistered)).flat();
  }
  const fed = [""];
  for (const [op, bytes] of node.ops) {
    if (op === "reset") fed.push("");
    else fed[fed.length - 1] += bytes ?? "";
  }
  return fed.flatMap((bytes) => scan(Buffer.from(bytes, "hex"), unregistered));
}

const triggers = (
  { trigger }: Boundary,
  node: Spec,
  surface: Surface,
  indifferent: boolean,
): boolean =>
  trigger(node, surface, indifferent) ||
  scanned(node).some((spec) => trigger(spec, surface, false));

export const BOUNDARIES: Boundary[] = [
  {
    receipt: 'PERMANENT docs/porting/strings.md "A String has no encoding tag either"',
    note: "a JS string holds no invalid UTF-8",
    trigger: (spec) =>
      spec.t === "str" && spec.enc !== "ASCII-8BIT"
        ? isLossy(spec.bytes)
        : spec.t === "sym"
          ? isLossy(spec.bytes)
          : false,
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
    receipt: 'PERMANENT docs/porting/strings.md "A String has no encoding tag either"',
    note: "TimeZone[] keeps the encoding of the first name asked for, and a packed zone's is binary",
    trigger: (spec) => {
      if (spec.t !== "packed" && spec.t !== "stream") return false;
      const specs = scanned(spec);
      return specs.some(
        (zone) => zone.t === "timezone" && specs.some((v) => v.t === "twz" && v.zone === zone.name),
      );
    },
    nondeterministic: true,
  },
  {
    receipt: 'PERMANENT packages/msgpack/CLAUDE.md "The unpacker is its own read loop"',
    note: "a map of String keys unpacks as a plain object, which moves integer-like keys first",
    trigger: (spec, surface, indifferent) =>
      spec.t === "map" && !indifferent && reorders(spec.v, surface === "native"),
    replace: (spec) => (spec.t === "map" ? { ...spec, v: ordered(spec.v) } : spec),
  },
  {
    receipt: 'PERMANENT packages/msgpack/CLAUDE.md "The unpacker is its own read loop"',
    note: "a HashWithIndifferentAccess is loaded from that plain object",
    trigger: (spec, _surface, indifferent) =>
      (spec.t === "hwia" || (spec.t === "map" && indifferent)) && reorders(spec.v, true),
    replace: (spec) =>
      spec.t === "hwia" || spec.t === "map" ? { ...spec, v: ordered(spec.v) } : spec,
  },
  {
    receipt: "PERMANENT packages/ruby-compat/lib/regexp.ts rbRegToS",
    note: "a JS RegExp has no x flag",
    trigger: (spec) =>
      spec.t === "regexp" && (spec.opts.includes("x") || /\(\?[mi]*x[mix-]*[:)]/.test(spec.source)),
  },
  {
    receipt: "PERMANENT packages/ruby-compat/lib/regexp.ts rbRegInitStr",
    note: "a JS RegExp compiles JS's grammar and not Onigmo's",
    trigger: (spec) =>
      spec.t === "regexp" && ONIGMO_ONLY.some((syntax) => syntax.test(spec.source)),
  },
  {
    receipt: "PERMANENT https://tc39.es/ecma262/#sec-numerictorawbytes",
    note: "a JS engine may quiet a signaling NaN",
    trigger: (spec) => spec.t === "float" && spec.v === "SNaN",
    nondeterministic: true,
  },
  {
    receipt: "PERMANENT docs/porting/dates.md",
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
    receipt: "PERMANENT https://tc39.es/ecma262/#sec-ecmascript-language-types-number-type",
    note: "a Time's utc_offset is a JS number, and a fraction of a second is exact in MRI",
    trigger: (spec) => spec.t === "time" && !Number.isInteger(Number(spec.off)),
  },
  {
    receipt: "PERMANENT vendor/ruby/v3.3.11/ext/pathname/pathname.c:1262",
    note: "Set.new and Pathname#zero? read the file a Pathname names, which a port reads asynchronously",
    trigger: (spec) => spec === DIRECTORY_SET,
    nondeterministic: true,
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
    receipt: "PERMANENT https://tc39.es/ecma262/#sec-escaperegexppattern",
    note: "a JS RegExp's source escapes a line terminator",
    trigger: (spec) => spec.t === "regexp" && /[\n\r\u2028\u2029]/.test(spec.source),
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
      if (triggers(boundary, node, surface, indifferent)) found.add(boundary);
    }
    return mapChildren(node, visit, indifferent);
  };
  visit(spec, false);
  return [...found];
}

export function withoutBoundaries({ surface, spec }: Case): Case {
  const reduce = (node: Spec, indifferent: boolean): Spec => {
    for (const boundary of BOUNDARIES) {
      if (!triggers(boundary, node, surface, indifferent)) continue;
      if (node.t === "stream") node = { ...node, io: undefined, ops: [] };
      else node = boundary.replace && node.t !== "packed" ? boundary.replace(node) : NIL;
    }
    return mapChildren(node, reduce, indifferent);
  };
  return { surface, spec: reduce(spec, false) };
}
