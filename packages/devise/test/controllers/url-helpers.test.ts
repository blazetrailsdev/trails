import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { camelize } from "@blazetrails/activesupport";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import "../test-helper.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";
import { User } from "../trails-app/app/active-record/user.js";
import { ApplicationController } from "../trails-app/app/controllers/application-controller.js";
import { teardown } from "../support/helpers.js";

describe("RoutesTest", () => {
  useDeviseSchema();

  class RoutesTest extends ControllerTestCase {
    static {
      this.tests(ApplicationController);
    }
  }

  let tc: RoutesTest;

  beforeEach(async ({ task }) => {
    tc = new RoutesTest(task.name);
    await tc.beforeSetup();
  });

  afterEach(async () => {
    await teardown(tc);
  });

  function assertPathAndUrl(name: string, prependPath: string | null = null): void {
    const request = tc.request as unknown as { path: string | null };
    const controller = tc.controller;
    request.path = "/users/session";
    const prefix = prependPath ? `${prependPath}_` : "";
    const ours = (kind: string, ...args: unknown[]) =>
      rbFSend(controller, camelize(`${prefix}${name}_${kind}`, "lower"), ...args);
    const theirs = (kind: string, ...args: unknown[]) =>
      rbFSend(tc, camelize(`${prefix}user_${name}_${kind}`, "lower"), ...args);

    expect(ours("path", "user")).toEqual(theirs("path"));
    expect(ours("url", "user")).toEqual(theirs("url"));

    expect(ours("path", "user")).toEqual(theirs("path"));
    expect(ours("url", "user")).toEqual(theirs("url"));

    expect(ours("path", "user", { param: 123 })).toEqual(theirs("path", { param: 123 }));
    expect(ours("url", "user", { param: 123 })).toEqual(theirs("url", { param: 123 }));

    request.path = null;
    expect(ours("path", new User())).toEqual(theirs("path"));
    expect(ours("url", new User())).toEqual(theirs("url"));
  }

  it("should alias session to mapped user session", () => {
    assertPathAndUrl("session");
    assertPathAndUrl("session", "new");
    assertPathAndUrl("session", "destroy");
  });

  it("should alias password to mapped user password", () => {
    assertPathAndUrl("password");
    assertPathAndUrl("password", "new");
    assertPathAndUrl("password", "edit");
  });

  it("should alias confirmation to mapped user confirmation", () => {
    assertPathAndUrl("confirmation");
    assertPathAndUrl("confirmation", "new");
  });

  it("should alias unlock to mapped user unlock", () => {
    assertPathAndUrl("unlock");
    assertPathAndUrl("unlock", "new");
  });

  it("should alias registration to mapped user registration", () => {
    assertPathAndUrl("registration");
    assertPathAndUrl("registration", "new");
    assertPathAndUrl("registration", "edit");
    assertPathAndUrl("registration", "cancel");
  });
});
