import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Post, PostVersion } from "../dummy-app/app/models.js";

describe("Post", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  it("inserts records into the correct table, post_versions", async () => {
    const post = await Post.create();
    expect(await PostVersion.count()).toBe(1);
    await post.update({ content: "Some new content" });
    expect(await PostVersion.count()).toBe(2);
    expect(await PaperTrail.Version.count()).toBe(0);
  });

  describe("with the first version", () => {
    it("have the correct index", async () => {
      const post = await Post.create();
      const version = (await post.versions.first())!;
      expect(await version.index()).toBe(0);
    });
  });

  it("have versions of the custom class", async () => {
    const post = await Post.create();
    expect((await post.versions.first())!.constructor.name).toBe("PostVersion");
  });

  describe("#changeset", () => {
    it("returns nil because the object_changes column doesn't exist", async () => {
      const post = await Post.create();
      await post.update({ content: "Some new content" });
      expect(await (await post.versions.last())!.changeset()).toBeNull();
    });
  });
});
