import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestCase } from "@blazetrails/actionpack/testing";
import { block } from "@blazetrails/ruby-compat/hash";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { SessionsController } from "../../lib/app/controllers/devise/sessions-controller.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { User } from "../trails-app/app/active-record/user.js";
import { swap, teardown } from "../support/helpers.js";

type Internals = Record<string, (...args: unknown[]) => unknown> & {
  request: { env: Record<string, unknown> };
  actionName: string;
};

describe("DeviseController", () => {
  useDeviseSchema();

  class SessionsTest extends TestCase {
    static {
      this.tests(SessionsController);
    }
  }

  let tc: SessionsTest;
  let controller: Internals;

  beforeEach(async ({ task }) => {
    tc = new SessionsTest(task.name);
    await tc.beforeSetup();
    controller = tc.controller as unknown as Internals;
    controller.request.env["devise.mapping"] = Devise.mappings["user"];
    controller.actionName = "new";
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("new builds the resource from the sanitized sign-in params and responds with it", async () => {
    const respondWith = vi.fn(async () => undefined);
    Object.defineProperty(controller, "respondWith", { value: respondWith });
    await controller.new();
    const resource = controller.resource();
    expect(resource).toBeInstanceOf(User);
    expect(respondWith).toHaveBeenCalledWith(resource, {
      methods: ["email", "password"],
      only: ["password"],
    });
  });

  it("respondWithNavigational runs the caller's block for a navigational format", async () => {
    const calls: string[] = [];
    await controller.respondWithNavigational(
      new User(),
      block(() => {
        calls.push("navigational");
      }),
    );
    expect(calls).toEqual(["navigational"]);
  });

  it("respondWithNavigational negotiates without a caller block", async () => {
    const respond = vi.fn(async () => undefined);
    Object.defineProperty(controller.constructor, "responder", {
      value: respond,
      configurable: true,
    });
    try {
      await controller.respondWithNavigational(new User());
      expect(respond).toHaveBeenCalledOnce();
    } finally {
      delete (controller.constructor as { responder?: unknown }).responder;
    }
  });

  it("_prefixes looks a multi-word scope up in its kebab-case directory", async () => {
    await swap(Devise, { scopedViews: true }, () => {
      controller.request.env["devise.mapping"] = Object.create(Devise.mappings["user"], {
        scopedPath: { value: "password_users" },
      });
      expect((controller._prefixes() as string[])[0]).toBe("password-users/sessions");
    });
  });
});
