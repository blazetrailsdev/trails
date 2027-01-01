import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { Dalli, MarshalError, UnmarshalError } from "../dalli.js";
import { Flags } from "../flags.js";
import type { ClientOptions } from "../client.js";

type Bytes = Uint8Array;
export type Serializer = { dump(value: unknown): unknown; load(value: Bytes): unknown };

type Ttl = number | bigint | string | { toI(): unknown };

export type RoutingOptions = {
  pToken?: string | null;
  lToken?: string | null;
};

export type ReadOptions = RoutingOptions & {
  raw?: boolean | null;
  cacheNils?: boolean | null;
};

export type WriteOptions = RoutingOptions & {
  raw?: boolean | null;
  compress?: boolean | null;
  stringFastpath?: boolean | null;
};

export type DeleteOptions = RoutingOptions & {
  dropValue?: boolean | null;
} & (
    | { invalidate?: boolean | null; tombstoneTtl?: false | null }
    | { invalidate: true; tombstoneTtl: Ttl }
  );

export type MetadataOptions = ReadOptions & {
  returnCas?: boolean | null;
  returnHitStatus?: boolean | null;
  returnLastAccess?: boolean | null;
  returnTtlRemaining?: boolean | null;
  skipLruBump?: boolean | null;
  vivifyTtl?: Ttl | false | null;
  recacheTtl?: number | bigint | string | null;
};

export type RequestOptions = ReadOptions & WriteOptions & MetadataOptions;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let _marshalWarningLogged = false;

/** @noRailsEquivalent PERMANENT */
const PlainObjectMarshal: Serializer = {
  dump: (value) => Marshal.dump(value, -1, true),
  load: (value) => Marshal.load(value),
};

export class ValueSerializer {
  static readonly DEFAULTS = Object.freeze({
    serializer: PlainObjectMarshal,
    stringFastpath: false,
  });

  static readonly OPTIONS = Object.freeze(Object.keys(ValueSerializer.DEFAULTS));

  serializationOptions: { serializer: Serializer; stringFastpath: boolean };

  constructor(protocolOptions: ClientOptions) {
    const sliced: { [key: string]: unknown } = {};
    for (const name of ValueSerializer.OPTIONS) {
      if (Object.hasOwn(protocolOptions, name))
        sliced[name] = (protocolOptions as Record<string, unknown>)[name];
    }
    this.serializationOptions = { ...ValueSerializer.DEFAULTS, ...sliced };
    if (!protocolOptions.silenceMarshalWarning) this.warnIfMarshalDefault(protocolOptions);
  }

  store(
    value: unknown,
    reqOptions: WriteOptions | null | undefined,
    bitflags: number,
  ): [Bytes, number] {
    if (reqOptions?.raw) return this.storeRaw(value, bitflags);
    if (this.isUseStringFastpath(value, reqOptions))
      return this.storeStringFastpath(value as string, bitflags);

    return [this.serializeValue(value), bitflags | Flags.SERIALIZED];
  }

  retrieve(value: Bytes, bitflags: number): unknown {
    const serialized = (bitflags & Flags.SERIALIZED) !== 0;
    if (serialized) {
      try {
        return this.serializer().load(value);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        throw new UnmarshalError("Unable to unmarshal value", { cause: error });
      }
    } else if ((bitflags & Flags.UTF8) !== 0) {
      return decoder.decode(value);
    } else {
      return value;
    }
  }

  serializer(): Serializer {
    return this.serializationOptions.serializer;
  }

  serializeValue(value: unknown): Bytes {
    try {
      const dumped = this.serializer().dump(value);
      return typeof dumped === "string" ? encoder.encode(dumped) : (dumped as Bytes);
    } catch (e) {
      if (e instanceof Timeout.Error) throw e;
      if (!(e instanceof Error)) throw e;
      const exc = new MarshalError(e.message);
      exc.cause = e;
      exc.stack = e.stack;
      throw exc;
    }
  }

  /** @internal */
  private storeRaw(value: unknown, bitflags: number): [Bytes, number] {
    if (!(typeof value === "string" || value instanceof Uint8Array)) {
      throw new MarshalError(
        `Dalli raw mode requires string values, got: ${rbObjClassname(value)}`,
      );
    }

    return [typeof value === "string" ? encoder.encode(value) : value, bitflags];
  }

  /**
   * @internal
   * @missingRailsCall serialize_value — PERMANENT
   */
  private storeStringFastpath(value: string | Bytes, bitflags: number): [Bytes, number] {
    if (value instanceof Uint8Array) return [value, bitflags];
    return [encoder.encode(value), bitflags | Flags.UTF8];
  }

  /** @internal */
  private isUseStringFastpath(
    value: unknown,
    reqOptions: WriteOptions | null | undefined,
  ): boolean {
    let fastpath = reqOptions?.stringFastpath;
    if (fastpath == null) fastpath = this.serializationOptions.stringFastpath;
    return !!fastpath && (typeof value === "string" || value instanceof Uint8Array);
  }

  /** @internal */
  private warnIfMarshalDefault(protocolOptions: ClientOptions): void {
    if (Object.hasOwn(protocolOptions, "serializer")) return;
    if (_marshalWarningLogged) return;

    Dalli.logger().warn(
      "SECURITY WARNING: Dalli is using Marshal for serialization. " +
        "Marshal can execute arbitrary code during deserialization. " +
        "If your memcached server could be compromised, consider using " +
        "a safer serializer: Dalli::Client.new(servers, serializer: Dalli::JSONSerializer)",
    );
    _marshalWarningLogged = true;
  }
}

Dalli.Protocol.ValueSerializer = ValueSerializer;
