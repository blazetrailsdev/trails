import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { Range } from "@blazetrails/ruby-compat/range";
import { byteslice } from "@blazetrails/ruby-compat/string/byte-methods";
import { forceEncoding } from "@blazetrails/ruby-compat/string/force-encoding";

export const ParserTools = {
  chars(data: Uint8Array, fromBytes: number | null, toBytes: number | null): string | Uint8Array {
    return forceEncoding(byteslice(data, new Range(fromBytes, toBytes))!, Encoding.UTF_8);
  },
};
