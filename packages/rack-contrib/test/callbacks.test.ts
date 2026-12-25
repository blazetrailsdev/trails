import { Builder, Lint, MockRequest, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { Callbacks } from "../lib/contrib/callbacks.js";

let oldStatus: number | undefined;

class Flame {
  call(env: RackEnv): void {
    env["flame"] = "F Lifo..";
  }
}

class Pacify {
  constructor(private readonly with_: string) {}

  call(env: RackEnv): void {
    env["peace"] = this.with_;
  }
}

class Finale {
  call(response: RackResponse): RackResponse {
    const [status, headers, body] = response;

    (headers as Record<string, string>)["last"] = "Finale";
    oldStatus = status;

    return [201, headers, body];
  }
}

class TheEnd {
  call(response: RackResponse): RackResponse {
    const [, headers, body] = response;

    (headers as Record<string, string>)["last"] = "TheEnd";
    return [201, headers, body];
  }
}

describe("Rack::Callbacks", () => {
  it("works for love and small stack trace", async () => {
    const callbackApp = new Callbacks(function () {
      this.before(Flame);
      this.before(Pacify, "with love");

      this.run(async (env) => [200, {}, [env["flame"] as string, env["peace"] as string]]);

      this.after(Finale);
      this.after(TheEnd);
    });

    const app = new Lint(
      new Builder(null, {}, (b) => {
        b.run(callbackApp as never);
      }).toApp(),
    );

    const response = await new MockRequest(app).get("/");

    expect(response.body).toBe("F Lifo..with love");

    expect(oldStatus).toBe(200);
    expect(response.status).toBe(201);

    expect(response.headers["last"]).toBe("TheEnd");
  });
});
