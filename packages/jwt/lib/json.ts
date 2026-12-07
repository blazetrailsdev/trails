import { JWT as JWTSeat } from "./namespaces.js";
export class JSON {
  static generate(data: unknown): string {
    return globalThis.JSON.stringify(data);
  }

  static parse(data: string | Uint8Array): unknown {
    return globalThis.JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data));
  }
}

JWTSeat.JSON = JSON;
