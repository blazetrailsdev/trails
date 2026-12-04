import { hashAset, hasKey } from "@blazetrails/ruby-compat/hash";
import type { RackHeaders } from "./index.js";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { clockTime } from "./utils.js";
import type { RackApp } from "./mock-request.js";
import { Rack } from "./namespaces.js";

export class Runtime {
  private app: RackApp | { call: RackApp };
  private headerName: string;

  constructor(app: RackApp | { call: RackApp }, name?: string) {
    this.app = app;
    this.headerName = "x-runtime";
    if (name) this.headerName += `-${String(name).toLowerCase()}`;
  }

  async call(env: Record<string, any>): Promise<[number, RackHeaders, any]> {
    const startTime = clockTime();
    const response = await (rbProcCall(this.app, env) as ReturnType<RackApp>);
    const [, headers] = response;
    const requestTime = clockTime() - startTime;

    if (!hasKey(headers, this.headerName)) {
      hashAset(headers, this.headerName, requestTime.toFixed(6));
    }

    return response;
  }
}

Rack.Runtime = Runtime;
