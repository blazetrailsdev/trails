import { hashAref } from "@blazetrails/ruby-compat/hash";
import { describe, it, expect, beforeEach } from "vitest";
import { ActionableError, NonActionable } from "@blazetrails/activesupport";
import { assertEmpty, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { ActionableExceptions } from "../../../lib/action-dispatch/middleware/actionable-exceptions.js";

const Actions: string[] = [];

class ActionError extends StandardError {
  declare static action: typeof ActionableError.ClassMethods.action;
}
include(ActionError, ActionableError);
constSet(TopLevel, "ActionError", ActionError);
ActionError.action("Successful action", () => {
  Actions.push("Action!");
});
ActionError.action("Failed action", () => {
  throw new Error("Inaction!");
});

const noop = async (): Promise<RackResponse> => [200, {}, (async function* () {})()];

function postEnv(params: Record<string, string>, headers: Record<string, unknown> = {}): RackEnv {
  const body = new URLSearchParams(params).toString();
  return {
    REQUEST_METHOD: "POST",
    PATH_INFO: ActionableExceptions.endpoint,
    CONTENT_TYPE: "application/x-www-form-urlencoded",
    "rack.input": new StringIO(body),
    ...headers,
  };
}

describe("ActionableExceptionsTest", () => {
  beforeEach(() => {
    Actions.length = 0;
  });

  it("dispatches an actionable error", async () => {
    const mw = new ActionableExceptions(noop);
    const res = await mw.call(
      postEnv(
        { error: ActionError.name, action: "Successful action", location: "/" },
        { "action_dispatch.show_detailed_exceptions": true },
      ),
    );

    expect(Actions).toEqual(["Action!"]);
    expect(res[0]).toBe(302);
    expect(hashAref(res[1], "location")).toBe("/");
  });

  it("cannot dispatch errors if not allowed", async () => {
    const mw = new ActionableExceptions(noop);
    await mw.call(
      postEnv(
        { error: ActionError.name, action: "Successful action", location: "/" },
        { "action_dispatch.show_detailed_exceptions": false },
      ),
    );

    assertEmpty(Actions);
  });

  it("dispatched action can fail", async () => {
    const mw = new ActionableExceptions(noop);
    await expect(
      mw.call(
        postEnv(
          { error: ActionError.name, action: "Failed action", location: "/" },
          { "action_dispatch.show_detailed_exceptions": true },
        ),
      ),
    ).rejects.toThrow("Inaction!");
  });

  it("cannot dispatch non-actionable errors", async () => {
    const mw = new ActionableExceptions(noop);
    await assertRaises([NonActionable], {}, () =>
      mw.call(
        postEnv(
          { error: "RuntimeError", action: "Inexistent action", location: "/" },
          { "action_dispatch.show_detailed_exceptions": true },
        ),
      ),
    );
  });

  it("cannot dispatch Inexistent errors", async () => {
    const mw = new ActionableExceptions(noop);
    await assertRaises([NonActionable], {}, () =>
      mw.call(
        postEnv(
          { error: "", action: "Inexistent action", location: "/" },
          { "action_dispatch.show_detailed_exceptions": true },
        ),
      ),
    );
  });

  it("catches invalid redirections", async () => {
    const mw = new ActionableExceptions(noop);
    const res = await mw.call(
      postEnv(
        { error: ActionError.name, action: "Successful action", location: "wss://example.com" },
        { "action_dispatch.show_detailed_exceptions": true },
      ),
    );
    expect(res[0]).toBe(400);
  });
});
