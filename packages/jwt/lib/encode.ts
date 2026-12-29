import { JWT as JWTSeat } from "./namespaces.js";
import { Token } from "./token.js";

export class Encode {
  private token: Token;
  private key: unknown;
  private algorithm: Parameters<Token["signBang"]>[0]["algorithm"];

  constructor(options: {
    payload: unknown;
    headers?: Record<string, unknown>;
    key: unknown;
    algorithm: Parameters<Token["signBang"]>[0]["algorithm"];
  }) {
    this.token = new Token({ payload: options.payload, header: options.headers });
    this.key = options.key;
    this.algorithm = options.algorithm;
  }

  segments(): string {
    this.token.verifyClaimsBang("numeric");
    this.token.signBang({ algorithm: this.algorithm, key: this.key });
    return this.token.jwt();
  }
}

JWTSeat.Encode = Encode;
