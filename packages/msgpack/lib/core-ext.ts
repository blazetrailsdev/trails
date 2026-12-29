import { Hash as RubyHash } from "@blazetrails/ruby-compat/hash";
import { include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import {
  rbCArray,
  rbCFalseClass,
  rbCFloat,
  rbCInteger,
  rbCNilClass,
  rbCString,
  rbCSymbol,
  rbCTrueClass,
  rbFSend,
  rbModDefineMethod,
} from "@blazetrails/ruby-compat/object";
import { MessagePack } from "./namespaces.js";
import { Packer } from "./packer.js";

export const CoreExt = {
  name: "MessagePack::CoreExt",
  /** @missingRailsCall to_msgpack_with_packer — PERMANENT */
  toMsgpack(this: unknown, packerOrIo: unknown = null): Uint8Array | Packer | null {
    if (packerOrIo != null && packerOrIo !== false) {
      if (rbObjIsKindOf(packerOrIo, Packer)) {
        return rbFSend(this, "toMsgpackWithPacker", packerOrIo) as Packer;
      } else {
        return MessagePack.pack(this, packerOrIo);
      }
    } else {
      return MessagePack.pack(this);
    }
  },
};

include(rbCNilClass, CoreExt);
/** @internal */
rbModDefineMethod(rbCNilClass, "toMsgpackWithPacker", function (this: null, packer: Packer) {
  packer.writeNil();
  return packer;
});

include(rbCTrueClass, CoreExt);
/** @internal */
rbModDefineMethod(rbCTrueClass, "toMsgpackWithPacker", function (this: true, packer: Packer) {
  packer.writeTrue();
  return packer;
});

include(rbCFalseClass, CoreExt);
/** @internal */
rbModDefineMethod(rbCFalseClass, "toMsgpackWithPacker", function (this: false, packer: Packer) {
  packer.writeFalse();
  return packer;
});

include(rbCFloat, CoreExt);
/** @internal */
rbModDefineMethod(
  rbCFloat,
  "toMsgpackWithPacker",
  function (this: number | { valueOf(): number }, packer: Packer) {
    packer.writeFloat(this);
    return packer;
  },
);

include(rbCString, CoreExt);
/** @internal */
rbModDefineMethod(
  rbCString,
  "toMsgpackWithPacker",
  function (this: string | Uint8Array, packer: Packer) {
    packer.writeString(this);
    return packer;
  },
);

include(rbCArray, CoreExt);
/** @internal */
rbModDefineMethod(rbCArray, "toMsgpackWithPacker", function (this: unknown[], packer: Packer) {
  packer.writeArray(this);
  return packer;
});

include(RubyHash, CoreExt);
/** @internal */
rbModDefineMethod(RubyHash, "toMsgpackWithPacker", function (this: object, packer: Packer) {
  packer.writeHash(this);
  return packer;
});

include(rbCSymbol, CoreExt);
/** @internal */
rbModDefineMethod(rbCSymbol, "toMsgpackWithPacker", function (this: symbol, packer: Packer) {
  packer.writeSymbol(this.valueOf());
  return packer;
});

include(rbCInteger, CoreExt);
/** @internal */
rbModDefineMethod(
  rbCInteger,
  "toMsgpackWithPacker",
  function (this: number | bigint, packer: Packer) {
    packer.writeInt(this);
    return packer;
  },
);

MessagePack.CoreExt = CoreExt;
