import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export interface LinkConfig {
  uri?: string;
  pattern?: string;
  rel?: string;
  type?: string;
}

export class HostMeta {
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _lines: string[];
  /** @internal */
  private _response: string;

  constructor(app: RackApp, block: (this: HostMeta, hostMeta: HostMeta) => void) {
    this._app = app;
    this._lines = [];
    block.call(this, this);
    this._response = this._lines.join("\n");
  }

  async call(env: RackEnv): Promise<RackResponse> {
    if (env["PATH_INFO"] === "/host-meta") {
      return [200, { "content-type": "application/host-meta" }, [this._response]];
    } else {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }

  /** @internal */
  /** @internal */
  link(config: LinkConfig): string[] {
    const line =
      config.uri != null ? `Link: <${config.uri}>;` : `Link-Pattern: <${config.pattern ?? ""}>;`;
    const fragments: string[] = [];
    if (config.rel != null) fragments.push(`rel="${config.rel}"`);
    if (config.type != null) fragments.push(`type="${config.type}"`);
    this._lines.push(`${line} ${fragments.join("; ")}`);
    return this._lines;
  }
}

Rack.HostMeta = HostMeta;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    HostMeta?: typeof HostMeta;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => HostMeta, null, "Rack::HostMeta"]]);
