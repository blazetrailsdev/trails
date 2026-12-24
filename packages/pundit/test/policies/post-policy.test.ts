import { rbInspect } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Matchers, permissions, permit } from "../../lib/rspec.js";
import { double } from "../spec-helper.js";
import { PostPolicy } from "../support/policies.js";

describe("PostPolicy", () => {
  let user: ReturnType<typeof double>;
  let ownPost: ReturnType<typeof double>;
  let otherPost: ReturnType<typeof double>;

  beforeEach(() => {
    user = double();
    ownPost = double(null, { user });
    otherPost = double(null, { user: double() });
  });

  permissions("isUpdate", "isShow", () => {
    it("is successful when all permissions match", async () => {
      await expect(PostPolicy).toPermit(user, ownPost);
    });

    it("fails when any permissions do not match", async () => {
      await expect(expect(PostPolicy).toPermit(user, otherPost)).rejects.toThrow();
    });

    it("uses the default description if not overridden", () => {
      expect(permit(user, ownPost).description).toBe(
        `permit ${rbInspect(user)} and ${rbInspect(ownPost)}`,
      );
    });

    describe("when the matcher description is overridden", () => {
      afterEach(() => {
        Matchers.setDescription(null);
      });

      it("sets a custom matcher description with a Proc", () => {
        user.role = "default_role";
        ownPost.id = 1;

        Matchers.setDescription(
          (user: { role: string }, record: { id: number }) =>
            `permit user with role ${user.role} to access record with ID ${record.id}`,
        );

        const { description } = permit(user, ownPost);
        expect(description).toBe("permit user with role default_role to access record with ID 1");
      });

      it("sets a custom matcher description with a string", () => {
        Matchers.setDescription("permit user");
        expect(permit(user, ownPost).description).toBe("permit user");
      });
    });
  });
});
