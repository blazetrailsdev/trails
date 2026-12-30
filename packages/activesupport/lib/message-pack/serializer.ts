import { fetch } from "@blazetrails/ruby-compat/hash";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbStrGetbyte } from "@blazetrails/ruby-compat/string/byte-methods";
import { Factory, type Pool } from "@blazetrails/msgpack";
import { delegate } from "../module-ext.js";
import { Extensions } from "./extensions.js";

const SIGNATURE = Uint8Array.of(0xcc, 0x80);
export const SIGNATURE_INT = 128;

export interface Serializer {
  dump(object: unknown): Uint8Array;
  load(dumped: Uint8Array | string): unknown;
  isSignature(dumped: Uint8Array | string): boolean;
  messagePackFactory: Factory;
  registerType(...args: Parameters<Factory["registerType"]>): void;
  warmup(): void;
}

export type SerializerHost = Serializer & {
  _messagePackFactory?: Factory;
  _messagePackPool?: Pool | null;
  messagePackPool(): Pool;
  installUnregisteredTypeHandler(): void;
};

export const Serializer = {
  dump(this: SerializerHost, object: unknown): Uint8Array {
    return this.messagePackPool().packer((packer) => {
      packer.write(SIGNATURE_INT);
      packer.write(object);
      return packer.fullPack();
    });
  },

  load(this: SerializerHost, dumped: Uint8Array | string): unknown {
    return this.messagePackPool().unpacker((unpacker) => {
      unpacker.feedReference(dumped);
      if (!rbEqual(unpacker.read(), SIGNATURE_INT))
        throw new RuntimeError("Invalid serialization format");
      return unpacker.fullUnpack();
    });
  },

  isSignature(dumped: Uint8Array | string): boolean {
    return rbStrGetbyte(dumped, 0) === SIGNATURE[0] && rbStrGetbyte(dumped, 1) === SIGNATURE[1];
  },

  get messagePackFactory(): Factory {
    const self = this as SerializerHost;
    return (self._messagePackFactory ??= new Factory());
  },

  set messagePackFactory(factory: Factory) {
    const self = this as SerializerHost;
    self._messagePackPool = null;
    self._messagePackFactory = factory;
  },

  warmup(this: SerializerHost): void {
    this.messagePackPool();
  },

  /** @internal */
  messagePackPool(this: SerializerHost): Pool {
    if (this._messagePackPool == null) {
      if (!Object.isFrozen(this.messagePackFactory)) {
        Extensions.install(this.messagePackFactory);
        this.installUnregisteredTypeHandler();
        this.messagePackFactory.freeze();
      }
      this._messagePackPool = this.messagePackFactory.pool(
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- parity:api:calls:args pairs this argument by the Ruby call name
        Number(toI(fetch(ENV, "TRAILS_MAX_THREADS", 5))),
      );
    }
    return this._messagePackPool;
  },

  /** @internal */
  installUnregisteredTypeHandler(this: SerializerHost): void {
    Extensions.installUnregisteredTypeError(this.messagePackFactory);
  },
};
delegate.call(Serializer, "registerType", { to: "messagePackFactory" });
