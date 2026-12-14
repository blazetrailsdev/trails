import { describe, expect, it } from "vitest";
import { ARGV, rbFLoad } from "@blazetrails/ruby-compat";
import type {} from "@blazetrails/vitest-matchers";
import "@blazetrails/vitest-matchers/setup";
import { Trails } from "@blazetrails/trailties";
import type { User } from "../../../app/models/user.ts";
import { fixture, useTestCase } from "../../test-helper.ts";

describe("ResetPasswordScriptTest", () => {
  useTestCase();

  it("resets a password without the current one and signs out every session", async () => {
    await expect(() => runScript("david@37signals.com", "a new secret123456")).toOutput(
      "Password has been reset\n",
    );

    const david = await fixture<User & { authenticate(p: string): Promise<unknown> }>(
      "users",
      "david",
    );
    expect(await (await david.reload()).authenticate("a new secret123456")).toBeTruthy();
    expect(await david.sessions.toArray()).toHaveLength(0);
  });

  async function runScript(...args: string[]): Promise<void> {
    const originalArguments = [...ARGV];
    ARGV.splice(0, ARGV.length, ...args);
    try {
      await rbFLoad(Trails.root()!.join("script/admin/reset-password").toString());
    } finally {
      ARGV.splice(0, ARGV.length, ...originalArguments);
    }
  }
});
