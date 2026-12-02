import { describe, expect, it } from "vitest";
import { VariantWithRecord } from "@blazetrails/activestorage";
import { StringIO } from "@blazetrails/ruby-compat";
import { fileFixture, fixture, useTestCase } from "../../test-helper.ts";
import type { User } from "../../../app/models/user.ts";

describe("User::AvatarTest", () => {
  useTestCase();

  it("avatar_variant is a resized variant of a variable avatar", async () => {
    const kevin = await fixture<User>("users", "kevin");
    await kevin.avatar.attach({
      io: new StringIO(fileFixture("moon.jpg")),
      filename: "moon.jpg",
      content_type: "image/jpeg",
    });

    expect(await kevin.avatarVariant()).toBeInstanceOf(VariantWithRecord);
  });

  it("avatar_variant is nil when the avatar cannot be resized", async () => {
    const kevin = await fixture<User>("users", "kevin");
    await kevin.avatar.attach({
      io: new StringIO(fileFixture("pixel.bmp")),
      filename: "pixel.bmp",
      content_type: "image/bmp",
    });

    expect(await kevin.avatarVariant()).toBeNull();
  });

  it("avatar_variant is nil without an avatar", async () => {
    expect(await (await fixture<User>("users", "kevin")).avatarVariant()).toBeNull();
  });
});
