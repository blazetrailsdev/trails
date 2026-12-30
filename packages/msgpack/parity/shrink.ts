import type { Pair, Spec, StreamOp } from "./value-spec.js";

export const MAX_CHECKS = 2000;

const NIL: Spec = { t: "nil" };

const ENVELOPES = new Set(["entry", "message", "packed", "stream"]);

function* without<T>(items: T[]): Generator<T[]> {
  if (items.length > 2) {
    const half = items.length >> 1;
    yield items.slice(0, half);
    yield items.slice(half);
  }
  for (let i = 0; i < items.length; i++) yield [...items.slice(0, i), ...items.slice(i + 1)];
}

function* eachOf<T>(items: T[], reduce: (item: T) => Iterable<T>): Generator<T[]> {
  for (const [i, item] of items.entries()) {
    for (const smaller of reduce(item)) {
      yield [...items.slice(0, i), smaller, ...items.slice(i + 1)];
    }
  }
}

function* towardZero(v: string): Generator<string> {
  const n = BigInt(v);
  if (n === 0n) return;
  yield "0";
  if (n < 0n) yield String(-n);
  for (let delta = n / 2n; delta !== 0n; delta /= 2n) yield String(n - delta);
  yield String(n > 0n ? n - 1n : n + 1n);
}

function* shorterHex(bytes: string): Generator<string> {
  if (bytes === "") return;
  yield "";
  const half = (bytes.length >> 2) << 1;
  if (half > 0) {
    yield bytes.slice(0, half);
    yield bytes.slice(half);
  }
  yield bytes.slice(0, -2);
  yield bytes.slice(2);
}

function* shorterText(v: string): Generator<string> {
  const characters = [...v];
  for (const kept of without(characters)) yield kept.join("");
}

function* fewer<S extends { times?: string }>(spec: S): Generator<S> {
  if (spec.times === undefined) return;
  const { times: _times, ...once } = spec;
  yield once as S;
  for (const times of towardZero(spec.times)) yield { ...spec, times };
}

function* simplerFloat(v: string): Generator<string> {
  for (const simple of ["0.0", "1.0", "1.5"]) {
    if (v === simple) return;
    yield simple;
  }
}

function* pair([k, v]: Pair): Generator<Pair> {
  for (const key of candidates(k)) yield [key, v];
  for (const value of candidates(v)) yield [k, value];
}

function* numbers(spec: Spec): Generator<Spec> {
  for (const candidate of candidates(spec)) if (candidate.t !== "nil") yield candidate;
}

function* named([name, v]: [string, Spec], reduce = candidates): Generator<[string, Spec]> {
  for (const value of reduce(v)) yield [name, value];
}

function* fields<S extends Spec>(spec: S, names: (keyof S)[]): Generator<Spec> {
  for (const name of names) {
    for (const value of towardZero(spec[name] as string)) yield { ...spec, [name]: value };
  }
}

function* specFields<S extends Spec>(
  spec: S,
  names: (keyof S)[],
  reduce = candidates,
): Generator<Spec> {
  for (const name of names) {
    for (const value of reduce(spec[name] as Spec)) yield { ...spec, [name]: value };
  }
}

function* shorterFeed([op, bytes]: StreamOp): Generator<StreamOp> {
  if (op === "feed") for (const shorter of shorterHex(bytes)) yield [op, shorter];
}

export function* candidates(spec: Spec): Generator<Spec> {
  if (spec.t === "nil") return;
  if (!ENVELOPES.has(spec.t)) yield NIL;
  switch (spec.t) {
    case "int":
      for (const v of towardZero(spec.v)) yield { ...spec, v };
      break;
    case "float":
      for (const v of simplerFloat(spec.v)) yield { ...spec, v };
      break;
    case "str":
    case "bin":
    case "sym":
      yield* fewer(spec);
      for (const bytes of shorterHex(spec.bytes)) yield { ...spec, bytes };
      break;
    case "ext":
    case "packed":
      for (const bytes of shorterHex(spec.bytes)) yield { ...spec, bytes };
      break;
    case "array":
    case "set":
      yield* spec.v;
      if (spec.t === "array") yield* fewer(spec);
      for (const v of without(spec.v)) yield { ...spec, v };
      for (const v of eachOf(spec.v, candidates)) yield { ...spec, v };
      break;
    case "map":
    case "hwia":
      yield* spec.v.flat();
      if (spec.t === "map") yield* fewer(spec);
      for (const v of without(spec.v)) yield { ...spec, v };
      for (const v of eachOf(spec.v, pair)) yield { ...spec, v };
      break;
    case "nest":
      yield spec.v;
      for (const depth of towardZero(spec.depth)) yield { ...spec, depth };
      yield* specFields(spec, ["v"]);
      break;
    case "rational":
      for (const n of towardZero(spec.n)) yield { ...spec, n };
      for (const d of towardZero(spec.d)) if (d !== "0") yield { ...spec, d };
      break;
    case "complex":
      yield spec.re;
      yield spec.im;
      yield* specFields(spec, ["re", "im"], numbers);
      break;
    case "range":
      yield spec.begin;
      yield spec.end;
      yield* specFields(spec, ["begin", "end"]);
      break;
    case "datetime":
      yield* fields(spec, ["h", "mi", "s", "ns", "off"]);
      break;
    case "time":
      yield* fields(spec, ["sec", "nsec", "off"]);
      break;
    case "twz":
      yield* fields(spec, ["sec", "nsec"]);
      break;
    case "duration":
      for (const parts of without(spec.parts)) yield { ...spec, parts };
      yield* specFields(spec, ["value"], numbers);
      for (const parts of eachOf(spec.parts, (part) => named(part, numbers)))
        yield { ...spec, parts };
      break;
    case "regexp":
      for (const opts of shorterText(spec.opts)) yield { ...spec, opts };
      for (const source of shorterText(spec.source)) yield { ...spec, source };
      break;
    case "bigdecimal":
    case "uri":
    case "ipaddr":
    case "pathname":
    case "safebuffer":
    case "object":
      for (const v of shorterText(spec.v)) yield { ...spec, v };
      break;
    case "entry":
      yield* specFields(spec, ["v", "expiresAt", "version"]);
      break;
    case "stream":
      for (const opts of without(spec.opts)) yield { ...spec, opts };
      for (const ops of without(spec.ops)) yield { ...spec, ops };
      if (spec.io) for (const io of without(spec.io)) yield { ...spec, io };
      for (const ops of eachOf(spec.ops, shorterFeed)) yield { ...spec, ops };
      break;
    case "message":
      for (const h of without(spec.h)) yield { ...spec, h };
      yield* specFields(spec, ["p"]);
      for (const h of eachOf(spec.h, (header) => named(header))) yield { ...spec, h };
      break;
  }
}

export async function shrink(
  spec: Spec,
  diverges: (spec: Spec) => boolean | Promise<boolean>,
  maxChecks = MAX_CHECKS,
): Promise<Spec> {
  if (!(await diverges(spec))) throw new Error("shrink was given a spec that does not diverge");
  const seen = new Set([JSON.stringify(spec)]);
  let checks = 0;
  for (let reduced = true; reduced;) {
    reduced = false;
    for (const candidate of candidates(spec)) {
      const key = JSON.stringify(candidate);
      if (seen.has(key)) continue;
      seen.add(key);
      if (++checks > maxChecks) return spec;
      if (await diverges(candidate)) {
        spec = candidate;
        reduced = true;
        break;
      }
    }
  }
  return spec;
}
