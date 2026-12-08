import { Config, Head, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { block as blockArg } from "@blazetrails/ruby-compat/hash";
import { rbInspect, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { expect, it, vi } from "vitest";

import { DummyApp } from "./dummy-app.js";
import type { SpecHelpers } from "./spec-helpers.js";

export function anyRackApplication(helpers: () => SpecHelpers): void {
  it("should not interfere with normal get requests", async () => {
    const h = helpers();
    expect((await h.get("/")).isOk).toBeTruthy();
    expect(h.body()).toBe("ok");
  });

  it("should not interfere with normal head requests", async () => {
    const h = helpers();
    expect((await h.head("/")).isOk).toBeTruthy();
  });

  it("should not leak changes to env", async () => {
    const h = helpers();
    const klass = h.describedClass;
    class Detector {
      constructor(readonly app: unknown) {}

      async call(env: RackEnv): Promise<RackResponse> {
        const was = { ...env };
        const res = (await rbProcCall(this.app, env)) as RackResponse;
        for (const [k, v] of Object.entries(was)) {
          if (rbEqual(env[k], v)) continue;

          throw new RuntimeError(
            `env[${rbInspect(k)}] changed from ${rbInspect(v)} to ${rbInspect(env[k])}`,
          );
        }
        return res;
      }
    }

    h.mockApp(null, {}, (builder) => {
      builder.use(Head);
      builder.use(
        Config,
        blockArg((e: RackEnv) => {
          e["rack.session"] ||= {};
        }),
      );
      builder.use(Detector);
      builder.use(klass);
      builder.run(DummyApp);
    });

    expect((await h.get("/..", { foo: "<bar>" })).isOk).toBeTruthy();
  });

  it("allows passing on values in env", async () => {
    const h = helpers();
    const klass = h.describedClass;
    class Changer {
      constructor(readonly app: unknown) {}

      call(env: RackEnv): unknown {
        env["foo.bar"] = 42;
        return rbProcCall(this.app, env);
      }
    }
    class Detector {
      constructor(readonly app: unknown) {}

      call(env: RackEnv): unknown {
        return rbProcCall(this.app, env);
      }
    }

    const call = vi.spyOn(Detector.prototype, "call");

    h.mockApp(null, {}, (builder) => {
      builder.use(Head);
      builder.use(
        Config,
        blockArg((e: RackEnv) => {
          e["rack.session"] ||= {};
        }),
      );
      builder.use(Changer);
      builder.use(klass);
      builder.use(Detector);
      builder.run(DummyApp);
    });

    expect((await h.get("/")).isOk).toBeTruthy();
    expect(call).toHaveBeenCalledWith(expect.objectContaining({ "foo.bar": 42 }));
  });
}
