import { JSON } from "@blazetrails/ruby-compat/json";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";

export class ClientDataMissingError extends Error {}

interface Data {
  type?: string | null;
  challenge: string;
  origin?: string | null;
  crossOrigin?: unknown;
  topOrigin?: unknown;
}

export class ClientData {
  /** @internal */
  private readonly clientDataJson: Uint8Array | null;
  private _data?: Data;

  constructor(clientDataJson: Uint8Array | null) {
    this.clientDataJson = clientDataJson;
  }

  type(): string | null {
    return this.data()["type"] ?? null;
  }

  challenge(): Uint8Array {
    return WebAuthn.standardEncoder().decode(this.data()["challenge"]);
  }

  origin(): string | null {
    return this.data()["origin"] ?? null;
  }

  /** @returnsUnknown PERMANENT */
  crossOrigin(): unknown {
    return this.data()["crossOrigin"] ?? null;
  }

  /** @returnsUnknown PERMANENT */
  topOrigin(): unknown {
    return this.data()["topOrigin"] ?? null;
  }

  hash(): Uint8Array {
    return OpenSSL.Digest.SHA256.digest(this.clientDataJson!);
  }

  /** @internal */
  private data(): Data {
    if (this._data === undefined) {
      if (this.clientDataJson != null) {
        this._data = JSON.parse(this.clientDataJson) as Data;
      } else {
        throw new ClientDataMissingError("Client Data JSON is missing");
      }
    }
    return this._data;
  }
}

WebAuthn.ClientData = ClientData;
WebAuthn.ClientDataMissingError = ClientDataMissingError;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ClientData, null, "WebAuthn::ClientData"],
  [() => ClientDataMissingError, null, "WebAuthn::ClientDataMissingError"],
]);
