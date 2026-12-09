import { pack, unpack1 } from "@blazetrails/ruby-compat/array";

export const B64 = {
  encode(bin: string | Uint8Array): string {
    return pack([bin], "m0");
  },

  decode(str: string): Uint8Array {
    return unpack1(str, "m0") as unknown as Uint8Array;
  },

  urlsafeEncode(bin: string | Uint8Array): string {
    let str = B64.encode(bin);
    str = str.replace(/[+/]/g, (c) => (c === "+" ? "-" : "_"));
    str = str.replaceAll("=", "");

    return str;
  },

  urlsafeDecode(str: string): Uint8Array {
    if (!str.endsWith("=") && str.length % 4 !== 0) {
      str = str.padEnd((str.length + 3) & ~3, "=");
      str = str.replace(/[-_]/g, (c) => (c === "-" ? "+" : "/"));
    } else {
      str = str.replace(/[-_]/g, (c) => (c === "-" ? "+" : "/"));
    }

    return B64.decode(str);
  },
};
