import { describe, expect, it } from "vitest";
import { permissions } from "../lib/rspec.js";

class MixedPolicy {
  constructor(_user: unknown, _record: unknown) {}
  async isShow(): Promise<boolean> {
    return true;
  }
  async isEdit(): Promise<boolean> {
    return false;
  }
}

describe("toPermit (trails-only)", () => {
  permissions("isShow", "isEdit", () => {
    it("fails both ways when only some permissions are granted", async () => {
      await expect(expect(MixedPolicy).toPermit("ada", "post")).rejects.toThrow(
        "Expected MixedPolicy to grant isShow and isEdit on post but isEdit was not granted",
      );
      await expect(expect(MixedPolicy).not.toPermit("ada", "post")).rejects.toThrow(
        "Expected MixedPolicy not to grant isShow and isEdit on post but isShow was granted",
      );
    });

    permissions("isEdit", () => {
      it("reads the innermost permissions", async () => {
        await expect(MixedPolicy).not.toPermit("ada", "post");
      });
    });

    it("reads its own permissions again after a nested block", async () => {
      await expect(expect(MixedPolicy).toPermit("ada", "post")).rejects.toThrow(/isEdit was not/);
    });
  });

  describe.concurrent("concurrently", () => {
    let arrived = 0;
    let release!: () => void;
    const together = new Promise<void>((resolve) => (release = resolve));
    const meet = (): Promise<void> => {
      if (++arrived === 2) release();
      return together;
    };

    permissions("isShow", () => {
      it("reads its own permissions while another test runs", async ({ expect }) => {
        await meet();
        await expect(MixedPolicy).toPermit("ada", "post");
      });
    });

    permissions("isEdit", () => {
      it("reads its own permissions while another test runs", async ({ expect }) => {
        await meet();
        await expect(MixedPolicy).not.toPermit("ada", "post");
      });
    });
  });
});
