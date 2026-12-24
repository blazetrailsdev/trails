import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../../spec-helper.js";
import { Banana, BananaVersion } from "../../dummy-app/app/models.js";

describe("Banana", () => {
  useTransactionalFixtures();

  it("is expected to be versioned", () => {
    expect(new Banana()).beVersioned();
  });

  describe("#versions", () => {
    it("returns instances of Kitchen::BananaVersion", { meta: { versioning: true } }, async () => {
      const banana = await Banana.createBang();
      expect(await banana.versions.first()).toBeInstanceOf(BananaVersion);
    });
  });
});
