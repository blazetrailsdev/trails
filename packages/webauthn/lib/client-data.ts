import { JSON } from "@blazetrails/ruby-compat/json";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Error } from "./error.js";
import { WebAuthn } from "./namespaces.js";

export class ClientDataMissingError extends Error {}

interface Data {
  type?: string | null;
  challenge: string;
  origin?: string | null;
  crossOrigin?: boolean | null;
  topOrigin?: string | null;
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

  crossOrigin(): boolean | null {
    return this.data()["crossOrigin"] ?? null;
  }

  topOrigin(): string | null {
    return this.data()["topOrigin"] ?? null;
  }

  hash(): Uint8Array {
    return OpenSSL.Digest.digest("SHA256", this.clientDataJson!);
  }

  /** @internal */
  private data(): Data {
    if (this._data === undefined) {
      if (this.clientDataJson != null) {
        this._data = JSON.parse(new TextDecoder().decode(this.clientDataJson)) as Data;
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
