import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { describeWithVersioning, withVersioning } from "@blazetrails/paper-trail/vitest";
import { User, Widget } from "../dummy-app/app/models.js";

describe("@blazetrails/paper-trail/vitest", () => {
  useTransactionalFixtures();

  describe("the reset before each test", () => {
    it("lets a test change the settings", () => {
      PaperTrail.enabled = true;
      PaperTrail.request().enabled = false;
      PaperTrail.request().whodunnit = "Alice";
      PaperTrail.request().controllerInfo = { ip: "1" };
    });

    it("puts them back for the next test", () => {
      expect(PaperTrail.isEnabled()).toBe(false);
      expect(PaperTrail.request().isEnabled()).toBe(true);
      expect(PaperTrail.request().whodunnit).toBeNull();
      expect(PaperTrail.request().controllerInfo).toEqual({});
    });
  });

  it("keeps versioning on until an async block settles", async () => {
    const widget = await withVersioning(async () => {
      const widget = await Widget.create({ name: "a" });
      expect(PaperTrail.isEnabled()).toBe(true);
      return widget;
    });
    expect(PaperTrail.isEnabled()).toBe(false);
    expect(await widget.versions.count()).toBe(1);
  });

  it("restores the earlier setting when an async block raises", async () => {
    await expect(
      withVersioning(async () => {
        await Promise.resolve();
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(PaperTrail.isEnabled()).toBe(false);
  });

  describeWithVersioning(() => {
    it("turns versioning on for a describe", () => {
      expect(PaperTrail.isEnabled()).toBe(true);
    });
  });

  it("says what beVersioned expected", () => {
    expect(() => expect(new User()).beVersioned()).toThrow(/expected .* to be versioned/s);
    expect(() => expect(new Widget()).not.beVersioned()).toThrow(
      /expected .* not to be versioned/s,
    );
    expect(Widget).not.beVersioned();
  });

  it("says what haveAVersionWith expected", { meta: { versioning: true } }, async () => {
    const widget = await Widget.create({ name: "a" });
    await widget.update({ name: "b" });
    await expect(widget).haveAVersionWith({ name: "a" });
    await expect(widget).not.haveAVersionWith({ name: "z" });
    await expect(expect(widget).haveAVersionWith({ name: "z" })).rejects.toThrow(
      /to have a version with/,
    );
  });
});
