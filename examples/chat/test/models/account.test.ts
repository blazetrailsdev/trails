import { describe, expect, it } from "vitest";
import { VariantWithRecord } from "@blazetrails/activestorage";
import { StringIO } from "@blazetrails/ruby-compat";
import { useTestCase, fileFixture, fixture } from "../test-helper.ts";
import type { Account } from "../../app/models/account.ts";

describe("AccountTest", () => {
  useTestCase();

  // Upstream test/models/account_test.rb:4-17 reads `settings.restrict_room_creation_to_administrators?` (has_json, Rails 8.2); Rails 8.1.4.1 store_accessor by operator ruling (2026-12-15).
  it("settings", async () => {
    const signal = await fixture<Account>("accounts", "signal");
    signal.restrict_room_creation_to_administrators = true;
    expect(signal.isRestrictRoomCreationToAdministrators()).toBeTruthy();
    expect(signal.readAttribute("settings")).toEqual({
      restrict_room_creation_to_administrators: true,
    });

    await signal.updateBang({ settings: { restrict_room_creation_to_administrators: "true" } });
    expect((await signal.reload()).isRestrictRoomCreationToAdministrators()).toBeTruthy();

    signal.restrict_room_creation_to_administrators = false;
    expect(signal.isRestrictRoomCreationToAdministrators()).toBeFalsy();
    expect(signal.readAttribute("settings")).toEqual({
      restrict_room_creation_to_administrators: false,
    });
    await signal.updateBang({ settings: { restrict_room_creation_to_administrators: "false" } });
    expect((await signal.reload()).isRestrictRoomCreationToAdministrators()).toBeFalsy();
  });

  it("logo_variant is a resized variant of a variable logo", async () => {
    const signal = await fixture<Account>("accounts", "signal");
    await signal.logo.attach({
      io: new StringIO(fileFixture("moon.jpg")),
      filename: "moon.jpg",
      content_type: "image/jpeg",
    });

    expect(await signal.logoVariant("large")).toBeInstanceOf(VariantWithRecord);
  });

  it("logo_variant is nil when the logo cannot be resized", async () => {
    const signal = await fixture<Account>("accounts", "signal");
    await signal.logo.attach({
      io: new StringIO(fileFixture("pixel.bmp")),
      filename: "pixel.bmp",
      content_type: "image/bmp",
    });

    expect(await signal.logoVariant("large")).toBeNull();
  });

  it("logo_variant is nil without a logo", async () => {
    expect(await (await fixture<Account>("accounts", "signal")).logoVariant("large")).toBeNull();
  });
});
