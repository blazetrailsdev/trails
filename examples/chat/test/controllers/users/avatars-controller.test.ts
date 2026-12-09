import { beforeEach, describe, expect, it } from "vitest";
import { fixture, fixtureFileUpload, useIntegrationTest } from "../../test-helper.ts";
import type { User } from "../../../app/models/user.ts";

const users = (label: string) => fixture<User>("users", label);

describe("Users::AvatarsControllerTest", () => {
  const t = useIntegrationTest();

  beforeEach(async () => {
    await t().signIn("david");
  });

  it("show initials", async () => {
    await t().get(t().userAvatarUrl((await users("kevin")).avatarToken()));
    t().assertSelect("text", { text: "K" });
  });

  it("show image", async () => {
    await (
      await users("kevin")
    ).updateBang({
      avatar: fixtureFileUpload("moon.jpg", "image/jpeg"),
    });
    await t().get(t().userAvatarUrl((await users("kevin")).avatarToken()));

    t().assertResponse(":success");
    expect(t().response.contentType).toEqual("image/webp");
  });

  it("show initials when image cannot be resized", async () => {
    await (
      await users("kevin")
    ).updateBang({
      avatar: fixtureFileUpload("pixel.bmp", "image/bmp"),
    });
    await t().get(t().userAvatarUrl((await users("kevin")).avatarToken()));

    t().assertResponse(":success");
    t().assertSelect("text", { text: "K" });
  });

  it("show image with invalid token responds 404", async () => {
    await t().get(t().userAvatarUrl("not-a-valid-token"));

    t().assertResponse(":not_found");
  });
});
