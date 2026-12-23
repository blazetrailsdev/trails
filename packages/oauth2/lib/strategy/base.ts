import type { Client } from "../client.js";

export class Base {
  /** @internal */
  _client: Client;

  constructor(client: Client) {
    this._client = client;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "OAuth2::Strategy::Base"]]);
