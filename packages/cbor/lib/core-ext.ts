import { Hash } from "@blazetrails/ruby-compat/hash";
import {
  rbCArray,
  rbCFalseClass,
  rbCFloat,
  rbCInteger,
  rbClassOf,
  rbCNilClass,
  rbCRegexp,
  rbCString,
  rbCSymbol,
  rbCTime,
  rbCTrueClass,
  rbModDefineMethod,
} from "@blazetrails/ruby-compat/object";
import { rbRegSource } from "@blazetrails/ruby-compat/regexp";
import { Generic } from "@blazetrails/ruby-compat/uri";
import { CBOR } from "./namespaces.js";
import type { Packer } from "./packer.js";
import { Simple } from "./simple.js";
import { Tagged } from "./tagged.js";

const TAG_TIME_EPOCH = 1;
const TAG_URI = 32;
const TAG_RE = 35;

function isPacker(io: unknown): io is Packer {
  return io != null && rbClassOf(io) === CBOR.Packer;
}

function delegateToPack(self: unknown, io: unknown): Uint8Array | null {
  return io == null ? CBOR.pack(self) : CBOR.pack(self, io);
}

rbModDefineMethod(rbCNilClass, "toCbor", function (this: null, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeNil();
  return io;
});

rbModDefineMethod(rbCTrueClass, "toCbor", function (this: true, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeTrue();
  return io;
});

rbModDefineMethod(rbCFalseClass, "toCbor", function (this: false, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeFalse();
  return io;
});

rbModDefineMethod(rbCInteger, "toCbor", function (this: number | bigint, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  if (Number.isSafeInteger(this)) io.writeFixnumValue(this as number);
  else io.writeBignumValue(BigInt(this));
  return io;
});

rbModDefineMethod(rbCFloat, "toCbor", function (this: number, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeFloatValue(this);
  return io;
});

rbModDefineMethod(rbCString, "toCbor", function (this: string | Uint8Array, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeStringValue(this);
  return io;
});

rbModDefineMethod(rbCArray, "toCbor", function (this: unknown[], io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeArrayValue(this);
  return io;
});

rbModDefineMethod(Hash, "toCbor", function (this: object, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeHashValue(this);
  return io;
});

rbModDefineMethod(rbCTime, "toCbor", function (this: unknown, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeProcessedValue(this, "toI", TAG_TIME_EPOCH);
  return io;
});

rbModDefineMethod(rbCRegexp, "toCbor", function (this: RegExp, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeProcessedValue(this, rbRegSource, TAG_RE);
  return io;
});

rbModDefineMethod(Generic, "toCbor", function (this: Generic, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeProcessedValue(this, "toString", TAG_URI);
  return io;
});

rbModDefineMethod(rbCSymbol, "toCbor", function (this: symbol, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeSymbolValue(this);
  return io;
});

rbModDefineMethod(Simple, "toCbor", function (this: Simple, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeSimpleValue(this);
  return io;
});

rbModDefineMethod(Tagged, "toCbor", function (this: Tagged, io: unknown = null) {
  if (!isPacker(io)) return delegateToPack(this, io);
  io.writeTaggedValue(this);
  return io;
});
