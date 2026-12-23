import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { double } from "../spec-helper.js";
import { Controller } from "../support/lib/controller.js";
import { Post } from "../support/models.js";

describe("Pundit::Helper", () => {
  let controller: Controller;
  let view: InstanceType<typeof Controller.View>;

  beforeEach(() => {
    const user = double();
    controller = new Controller(user, "update", double());
    view = new Controller.View(controller);
  });

  describe("#policy_scope", () => {
    it("doesn't flip pundit_policy_scoped?", () => {
      const scoped = view.policyScope(Post);

      expect(scoped).toBe(Post.published());
      expect(controller.isPunditPolicyScoped()).toBeRubyFalsy();
    });
  });
});
