import type { EncodedToken } from "../encoded-token.js";

export class ClaimsContext {
  private _token: EncodedToken;

  constructor(token: EncodedToken) {
    this._token = token;
  }

  get header(): Record<string, unknown> {
    return this._token.header;
  }

  get unverifiedPayload(): unknown {
    return this._token.unverifiedPayload;
  }

  get payload(): unknown {
    return this.unverifiedPayload;
  }
}
