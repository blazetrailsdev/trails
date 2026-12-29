import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { JWT as JWTSeat } from "./namespaces.js";

export class JSON {
  static generate(data: unknown): string {
    return globalThis.JSON.stringify(data, (_key, v: unknown) =>
      typeof v === "symbol" ? rbObjAsString(v) : v,
    );
  }

  static parse(data: string | Uint8Array): unknown {
    if (typeof data !== "string") {
      try {
        data = new TextDecoder("utf-8", { fatal: true }).decode(data);
      } catch (e) {
        if (!(e instanceof TypeError)) throw e;

        throw new SyntaxError("source sequence is illegal/malformed utf-8", { cause: e });
      }
    }
    return globalThis.JSON.parse(data);
  }
}

JWTSeat.JSON = JSON;
