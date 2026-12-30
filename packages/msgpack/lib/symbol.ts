import { rbClearMethodCache } from "@blazetrails/ruby-compat/include";
import { rbCSymbol } from "@blazetrails/ruby-compat/object";

export function toMsgpackExt(this: symbol): string {
  return this.valueOf().description!;
}

export function fromMsgpackExt(data: Uint8Array): symbol {
  try {
    return Symbol.for(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data));
  } catch (error) {
    if (!(error instanceof globalThis.TypeError)) throw error;
    return Symbol.for(Array.from(data, (byte) => String.fromCharCode(byte)).join(""));
  }
}

Object.assign(rbCSymbol.prototype, { toMsgpackExt });
rbClearMethodCache();
Object.assign(rbCSymbol, { fromMsgpackExt });
