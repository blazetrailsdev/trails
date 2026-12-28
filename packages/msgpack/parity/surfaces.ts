import { MessagePack, Extensions } from "@blazetrails/activesupport/message-pack";
import { Coder } from "@blazetrails/activesupport/cache/coder";
import { Entry } from "@blazetrails/activesupport/cache/entry";
import { SerializerWithFallback } from "@blazetrails/activesupport/cache/serializer-with-fallback";
import { DefaultFactory, Factory, Time as MessagePackTime, Timestamp } from "@blazetrails/msgpack";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Time } from "@blazetrails/date";
import { build, canonicalize, seatMessage, type MessageClass } from "./build.js";
import { some, type Case, type Spec, type Surface } from "./value-spec.js";

export interface RigError {
  phase: string;
  class: string;
  message: string;
}

export interface Result {
  msgpack?: string;
  factory?: string;
  built?: string;
  bytes?: string;
  loaded?: string;
  repacked?: string;
  error?: RigError;
}

export interface Port {
  dump(value: unknown, spec: Spec): Uint8Array;
  load(bytes: Uint8Array): unknown;
}

function factoryPort(factory: Factory): Port {
  return {
    dump: (value) => factory.dump(value),
    load: (bytes) => factory.load(bytes),
  };
}

function extensionsFactory(unregistered?: (factory: Factory) => void): Factory {
  const factory = new Factory();
  Extensions.install(factory);
  unregistered?.(factory);
  return factory;
}

function timestampFactory(): Factory {
  const factory = new Factory();
  factory.registerType(Timestamp.TYPE, Time, {
    packer: MessagePackTime.Packer,
    unpacker: MessagePackTime.Unpacker,
  });
  return factory;
}

const timestamps = factoryPort(timestampFactory());

const coder = new Coder(SerializerWithFallback.get("message_pack") as never, Zlib);

const PORTS: Partial<Record<Surface, Port>> = {
  native: factoryPort(DefaultFactory),
  float32: {
    dump: (value) => DefaultFactory.packer().writeFloat32(value).fullPack() as Uint8Array,
    load: (bytes) => DefaultFactory.load(bytes),
  },
  timestamp: {
    ...timestamps,
    load: (bytes) => {
      const time = timestamps.load(bytes);
      return time instanceof Time ? time.getlocal(0) : time;
    },
  },
  extensions: factoryPort(extensionsFactory()),
  error: factoryPort(extensionsFactory((f) => Extensions.installUnregisteredTypeError(f))),
  fallback: factoryPort(extensionsFactory((f) => Extensions.installUnregisteredTypeFallback(f))),
  serializer: {
    dump: (value) => MessagePack.dump(value),
    load: (bytes) => MessagePack.load(bytes),
  },
  cache: {
    dump: (value) =>
      MessagePack.CacheSerializer.dump(value instanceof Entry ? value.pack() : value),
    load: (bytes) => MessagePack.CacheSerializer.load(bytes),
  },
  coder: {
    dump: (value, spec) =>
      coder.dumpCompressed(
        value as Entry,
        Number((spec as { threshold: string }).threshold),
      ) as Uint8Array,
    load: (bytes) => coder.load(bytes),
  },
};

export function seatEncryption(message: MessageClass, port: Port): void {
  seatMessage(message);
  PORTS.encryption = port;
}

class PhaseError extends Error {
  constructor(readonly error: RigError) {
    super(error.message);
  }
}

function attempt<T>(phase: string, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    throw new PhaseError({
      phase,
      class: e instanceof Error ? String(rbModName(e.constructor)) : typeof e,
      message: e instanceof Error ? e.message : String(e),
    });
  }
}

function capture(result: Result, fn: () => void): void {
  try {
    fn();
  } catch (e) {
    if (!(e instanceof PhaseError)) throw e;
    result.error = e.error;
  }
}

const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");

export function evaluate({ surface, spec }: Case, gemBytes?: string): Result {
  const port = PORTS[surface];
  if (!port) throw new Error(`no ${surface} surface is seated`);
  const symbolHeaders = some(spec, (node) => node.t === "message" && node.keys === "sym");
  const described = (value: unknown): string => {
    const text = canonicalize(value);
    return symbolHeaders ? text.replaceAll('"header:3A', '"header:') : text;
  };
  const result: Result = {};
  capture(result, () => {
    if (spec.t === "packed") {
      result.bytes = base64(build(spec) as Uint8Array);
      return;
    }
    const value = attempt("build", () => build(spec));
    result.built = attempt("describe", () => described(value));
    result.bytes = base64(attempt("dump", () => port.dump(value, spec)));
  });
  const dumped = gemBytes ?? result.bytes;
  if (dumped === undefined || result.error) return result;
  capture(result, () => {
    const loaded = attempt("load", () => port.load(Uint8Array.from(Buffer.from(dumped, "base64"))));
    result.loaded = attempt("describe", () => described(loaded));
    const repacked = base64(attempt("reload", () => port.dump(loaded, spec)));
    if (repacked !== dumped) result.repacked = repacked;
  });
  return result;
}
