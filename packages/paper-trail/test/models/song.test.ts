import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { Song } from "../dummy-app/app/models.js";

describe("Song", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("#joins", () => {
    it("sets event to 'create' when a new record is created", async () => {
      await Song.createBang();
      const result = await Song.joins(":versions")
        .select("songs.id, max(versions.event) as event")
        .group("songs.id")
        .first();
      expect((result as unknown as { event: string }).event).toBe("create");
    });
  });

  describe("when the default accessor, length=, is overwritten", () => {
    it("returns overwritten value on reified instance", async () => {
      const song = await Song.create({ length: 4 });
      await song.update({ length: 5 });
      expect(song.length).toBe(5);
      expect(((await (await song.versions.last())!.reify()) as Song).length).toBe(4);
    });
  });

  describe("when song name is a virtual attribute (no such db column)", () => {
    it("returns overwritten virtual attribute on the reified instance", async () => {
      const song = await Song.create({ length: 4 });
      await song.update({ length: 5 });
      song.name = "Good Vibrations";
      await song.save();
      song.name = "Yellow Submarine";
      expect(song.name).toBe("Yellow Submarine");
      expect(((await (await song.versions.last())!.reify()) as Song).name).toBe("Good Vibrations");
    });
  });
});
