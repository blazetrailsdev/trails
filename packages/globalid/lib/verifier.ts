import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { GlobalID } from "./global-id.js";

export class Verifier extends MessageVerifier {
  protected override encode(data: string | Uint8Array): string {
    const buf = typeof data === "string" ? Buffer.from(data, "latin1") : Buffer.from(data);
    return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
  }

  protected override decode(data: string): Buffer {
    let str = data;
    if (!str.endsWith("=") && str.length % 4 !== 0) {
      str = str.padEnd((str.length + 3) & ~3, "=");
    }
    str = str.replace(/-/g, "+").replace(/_/g, "/");

    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(str) || str.length % 4 !== 0) {
      throw new ArgumentError("invalid base64");
    }
    return Buffer.from(str, "base64");
  }
}

GlobalID.Verifier = Verifier;
