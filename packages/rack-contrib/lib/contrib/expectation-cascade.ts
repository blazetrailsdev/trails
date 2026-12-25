import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

export class ExpectationCascade {
  static readonly Expect = "HTTP_EXPECT";
  static readonly ContinueExpectation = "100-continue";

  static readonly ExpectationFailed: RackResponse = [417, { "content-type": "text/html" }, []];
  static readonly NotFound: RackResponse = [404, { "content-type": "text/html" }, []];

  readonly apps: (RackApp | { call: RackApp })[];

  constructor(block?: (cascade: ExpectationCascade) => void) {
    this.apps = [];
    if (block !== undefined) block(this);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const { Expect, ContinueExpectation, NotFound, ExpectationFailed } = ExpectationCascade;
    const setExpectation = env[Expect] !== ContinueExpectation;
    try {
      if (setExpectation) env[Expect] = ContinueExpectation;
      for (const app of this.apps) {
        const result = (await rbProcCall(app, env)) as RackResponse;
        if (Math.trunc(result[0]) !== 417) return result;
      }
      return setExpectation ? NotFound : ExpectationFailed;
    } finally {
      if (setExpectation) delete env[Expect];
    }
  }

  append(app: RackApp | { call: RackApp }): (RackApp | { call: RackApp })[] {
    this.apps.push(app);
    return this.apps;
  }
}

Rack.ExpectationCascade = ExpectationCascade;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    ExpectationCascade?: typeof ExpectationCascade;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ExpectationCascade, null, "Rack::ExpectationCascade"]]);
