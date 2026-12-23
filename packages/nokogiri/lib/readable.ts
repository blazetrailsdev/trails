import { Exception } from "@blazetrails/ruby-compat/exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Nokogiri } from "./namespaces.js";
import type { Parser } from "./xml/sax/parser.js";

export interface Readable {
  read(length?: number): string | Uint8Array | null;
  isEmpty?(): boolean;
  isEof?(): boolean;
}

export function readSource(data: string | Readable): string | Uint8Array {
  return typeof data === "string" ? data : (data.read() ?? "");
}

type IoState = { io: Readable; unread: Uint8Array };
const ios = new Map<number, IoState>();
let ioIndex = 0;
let cIoRead: number | null = null;
let cIoClose: number | null = null;
let ioReadException: { error: unknown } | null = null;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function nokoIoCallbacks(io: Readable): [ioread: number, ioclose: number, ioctx: number] {
  const libxml = Nokogiri.LibXml2!;
  cIoRead ??= libxml.addFunction(nokoIoReadProtected, "iiii");
  cIoClose ??= libxml.addFunction(nokoIoClose, "ii");
  ios.set(++ioIndex, { io, unread: new Uint8Array(0) });
  return [cIoRead, cIoClose, ioIndex];
}

/** @internal */
function nokoIoRead(state: IoState, cBuffer: number, cBufferLen: number): number {
  let rbReadString: unknown = state.unread;
  if (state.unread.length === 0) {
    try {
      rbReadString = state.io.read(cBufferLen);
      if (typeof rbReadString === "string" && /[\uD800-\uDBFF]$/.test(rbReadString)) {
        rbReadString += (state.io.read(1) as string | null) ?? "";
      }
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      return -1;
    }
  }

  if (rbReadString == null) return 0;
  if (typeof rbReadString === "string") rbReadString = new TextEncoder().encode(rbReadString);
  if (!(rbReadString instanceof Uint8Array)) return -1;

  const safeLen = Math.min(rbReadString.length, cBufferLen);
  Nokogiri.LibXml2!.heapU8().set(rbReadString.subarray(0, safeLen), cBuffer);
  state.unread = rbReadString.subarray(safeLen);

  return safeLen;
}

/** @internal */
function nokoIoReadProtected(io: number, cBuffer: number, cBufferLen: number): number {
  try {
    return nokoIoRead(ios.get(io)!, cBuffer, cBufferLen);
  } catch (error) {
    ioReadException = { error };
    return -1;
  }
}

/** @internal */
export function nokoIoReadResetException(): void {
  ioReadException = null;
}

/** @internal */
export function nokoIoReadTakeException(): { error: unknown } | null {
  const rbException = ioReadException;
  ioReadException = null;
  return rbException;
}

/** @internal */
export function nokoIoReadRaiseException(rbException: { error: unknown }): never {
  throw rbException.error;
}

/** @internal */
function nokoIoClose(io: number): number {
  ios.delete(io);
  return 0;
}

/** @internal */
export function nokoIoWrite(
  io: { write(string: Uint8Array): number },
  cBuffer: Uint8Array,
): number {
  try {
    return io.write(cBuffer.slice());
  } catch (e) {
    if (e instanceof Exception && !(e instanceof StandardError)) throw e;
    return -1;
  }
}

type SaxState = { rbSaxParser: Parser; exception: { error: unknown } | null };

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export const saxStates = new Map<number, SaxState>();

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function nokoXmlSaxParserProtect(
  ctxt: number,
  rbSaxParser: Parser,
  parse: (ctxt: number) => number,
): number {
  const state: SaxState = { rbSaxParser, exception: null };
  const previous = saxStates.get(ctxt);
  saxStates.set(ctxt, state);
  nokoIoReadResetException();
  let status: number;
  try {
    status = parse(ctxt);
  } finally {
    if (previous === undefined) saxStates.delete(ctxt);
    else saxStates.set(ctxt, previous);
  }
  const rbIoReadException = nokoIoReadTakeException();
  if (state.exception !== null) throw state.exception.error;
  if (rbIoReadException !== null) nokoIoReadRaiseException(rbIoReadException);
  return status;
}
