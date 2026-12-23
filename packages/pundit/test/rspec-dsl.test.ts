import { extend } from "@blazetrails/ruby-compat/include";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { DSL, permissions } from "../lib/rspec.js";
import { double } from "./spec-helper.js";
import { Post } from "./support/models.js";
import { PostPolicy } from "./support/policies.js";

describe("Pundit RSpec DSL", () => {
  let fakeRspec: {
    describe: Mock<(description: string, metadata: object, block: () => unknown) => unknown>;
  } & typeof DSL;
  const block = () => "block content";

  let user: unknown;
  let otherUser: unknown;
  let post: Post;
  const policy = PostPolicy;

  beforeEach(() => {
    fakeRspec = { describe: vi.fn() } as never;
    extend(fakeRspec, DSL);
    user = double();
    otherUser = double();
    post = new Post(user);
  });

  it("calls describe with the correct metadata and without :focus", () => {
    const expectedMetadata = { permissions: ["item1", "item2"], caller: expect.any(Array) };

    fakeRspec.permissions("item1", "item2", block);

    expect(fakeRspec.describe).toHaveBeenCalledExactlyOnceWith(
      "item1 and item2",
      expectedMetadata,
      expect.any(Function),
    );
    expect(fakeRspec.describe.mock.calls[0][2]()).toBe("block content");
  });

  it("calls describe with the correct metadata and with :focus", () => {
    const expectedMetadata = {
      permissions: ["item1", "item2"],
      caller: expect.any(Array),
      focus: true,
    };

    fakeRspec.permissions("item1", "item2", ":focus", block);

    expect(fakeRspec.describe).toHaveBeenCalledExactlyOnceWith(
      "item1 and item2",
      expectedMetadata,
      expect.any(Function),
    );
    expect(fakeRspec.describe.mock.calls[0][2]()).toBe("block content");
  });

  describe("#permit", () => {
    describe("when not appropriately wrapped in permissions", () => {
      it("raises a descriptive error", async () => {
        await expect(expect(policy).toPermit(user, post)).rejects.toThrow(
          new KeyError(
            "No permissions in example metadata, did you forget to wrap with `permissions :show?, ...`?",
          ),
        );
      });
    });

    permissions("isEdit", "isUpdate", () => {
      it("succeeds when action is permitted", async () => {
        await expect(policy).toPermit(user, post);
      });

      describe("when it fails", () => {
        it("fails with a descriptive error message", async () => {
          await expect(expect(policy).toPermit(otherUser, post)).rejects.toThrow(
            /^Expected PostPolicy to grant isEdit and isUpdate on Post but isEdit and isUpdate were not granted$/,
          );
        });
      });

      describe("when negated", () => {
        it("succeeds when action is not permitted", async () => {
          await expect(policy).not.toPermit(otherUser, post);
        });

        describe("when it fails", () => {
          it("fails with a descriptive error message", async () => {
            await expect(expect(policy).not.toPermit(user, post)).rejects.toThrow(
              /^Expected PostPolicy not to grant isEdit and isUpdate on Post but isEdit and isUpdate were granted$/,
            );
          });
        });
      });
    });
  });
});
