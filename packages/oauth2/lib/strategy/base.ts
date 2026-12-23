import type { Client } from "../client.js";

export class Base {
  protected client: Client;

  constructor(client: Client) {
    this.client = client;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "OAuth2::Strategy::Base"]]);
