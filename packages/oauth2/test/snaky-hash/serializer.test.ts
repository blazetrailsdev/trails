import { Mash } from "@blazetrails/hashie/mash.js";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SnakyHash } from "../../lib/snaky-hash/snaky-hash.js";
import { itBehavesLikeASerializedHash, type HashKlass } from "./support/a-serialized-hash.js";

describe("SnakyHash::Serializer", () => {
  describe("when included via argument to SnakyHash::Snake", () => {
    class WithSerializer extends Mash {}
    include(WithSerializer, new SnakyHash.Snake({ keyType: "string", serializer: true }));
    const hashKlass = WithSerializer as unknown as HashKlass;

    itBehavesLikeASerializedHash(hashKlass);

    describe("#dump", () => {
      let instance: ReturnType<HashKlass["get"]>;

      beforeEach(() => {
        instance = hashKlass.get({ hello: "World" });
      });

      afterEach(() => {
        hashKlass.dumpValueExtensions().reset();
        hashKlass.dumpHashExtensions().reset();
      });

      it("returns a JSON string", () => {
        const value = instance.dump();
        expect(value).toBe('{"hello":"World"}');
      });
    });
  });

  describe("when extended", () => {
    class WithExtendedSerializer extends Mash {}
    include(WithExtendedSerializer, new SnakyHash.Snake({ keyType: "string", serializer: false }));
    extend(WithExtendedSerializer, SnakyHash.Serializer);
    const hashKlass = WithExtendedSerializer as unknown as HashKlass;

    describe("#dump", () => {
      let instance: ReturnType<HashKlass["get"]>;

      beforeEach(() => {
        instance = hashKlass.get({ hello: "World" });
      });

      afterEach(() => {
        hashKlass.dumpValueExtensions().reset();
        hashKlass.dumpHashExtensions().reset();
      });

      it("returns a JSON string", () => {
        const value = instance.dump();
        expect(value).toBe('{"hello":"World"}');
      });
    });

    itBehavesLikeASerializedHash(hashKlass);
  });
});
