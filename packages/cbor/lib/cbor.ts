import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { constSet, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjClassname } from "@blazetrails/ruby-compat/object";
import { MalformedFormatError } from "./error.js";
import { CBOR } from "./namespaces.js";
import { Packer } from "./packer.js";
import { Unpacker, type UnpackerOptions } from "./unpacker.js";

export const TAG_URI = constSet(CBOR, "TAG_URI", 32 as const);
export const TAG_REGEXP = constSet(CBOR, "TAG_REGEXP", 35 as const);

function messagePackPack(argv: unknown[]): Uint8Array | null {
  let io: unknown = null;

  switch (argv.length) {
    case 2:
      io = argv[1];
      break;
    case 1:
      break;
    default:
      throw new ArgumentError(`wrong number of arguments (${argv.length} for 1..2)`);
  }
  const v = argv[0];

  const pk = new Packer(io, {});
  pk.write(v);

  let retval: Uint8Array | null;
  if (io != null) {
    pk.flush();
    retval = null;
  } else {
    retval = pk.toString();
  }

  pk.clear();

  return retval;
}

function messagePackUnpack(argv: unknown[]): unknown {
  let options: unknown = null;
  let keysAsSymbols = false;

  switch (argv.length) {
    case 2:
      options = argv[1];
      if (options === ":keysAsSymbols") {
        keysAsSymbols = true;
      } else if (options != null) {
        if (!rbObjIsKindOf(options, Hash)) {
          throw new ArgumentError(`expected Hash but found ${rbObjClassname(options)}.`);
        }
        const v = (options as UnpackerOptions).symbolizeKeys;
        keysAsSymbols = v != null && v !== false;
      }
      break;
    case 1:
      break;
    default:
      throw new ArgumentError(`wrong number of arguments (${argv.length} for 1)`);
  }

  let src: unknown = argv[0];
  let io: unknown = null;
  if (typeof src !== "string" && !(src instanceof Uint8Array)) {
    io = src;
    src = null;
  }

  const uk = new Unpacker(io, {});

  uk.buffer.setWriteReferenceThreshold(0);

  uk.setKeysAsSymbols(keysAsSymbols);
  uk.setReconstructFromTags(options);

  if (src != null) {
    uk.feed(src as string | Uint8Array);
  }

  const obj = uk.read();

  if (uk.buffer.topReadableSize() > 0) {
    throw new MalformedFormatError("extra bytes follow after a deserialized object");
  }

  return obj;
}

export function encode(arg: unknown): Uint8Array;
export function encode(arg: unknown, io: unknown): Uint8Array | null;
export function encode(...argv: unknown[]): Uint8Array | null {
  return messagePackPack(argv);
}

export function dump(arg: unknown): Uint8Array;
export function dump(arg: unknown, io: unknown): Uint8Array | null;
export function dump(...argv: unknown[]): Uint8Array | null {
  return messagePackPack(argv);
}

export function pack(arg: unknown): Uint8Array;
export function pack(arg: unknown, io: unknown): Uint8Array | null;
export function pack(...argv: unknown[]): Uint8Array | null {
  return messagePackPack(argv);
}

/** @returnsUnknown PERMANENT */
export function decode(arg: unknown, options?: UnpackerOptions | ":keysAsSymbols" | null): unknown;
export function decode(...argv: unknown[]): unknown {
  return messagePackUnpack(argv);
}

/** @returnsUnknown PERMANENT */
export function load(arg: unknown, options?: UnpackerOptions | ":keysAsSymbols" | null): unknown;
export function load(...argv: unknown[]): unknown {
  return messagePackUnpack(argv);
}

/** @returnsUnknown PERMANENT */
export function unpack(arg: unknown, options?: UnpackerOptions | ":keysAsSymbols" | null): unknown;
export function unpack(...argv: unknown[]): unknown {
  return messagePackUnpack(argv);
}

CBOR.encode = encode;
CBOR.dump = dump;
CBOR.pack = pack;
CBOR.decode = decode;
CBOR.load = load;
CBOR.unpack = unpack;
