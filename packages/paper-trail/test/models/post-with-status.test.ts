import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { describeWithVersioning } from "@blazetrails/paper-trail/vitest";
import { PostWithStatus } from "../dummy-app/app/models.js";

describe("PostWithStatus", () => {
  useTransactionalFixtures();

  describeWithVersioning(() => {
    const createPost = () => PostWithStatus.createBang({ status: "draft" });

    it("saves the enum value in versions", async () => {
      const post = await createPost();
      await post.publishedBang();
      await post.archivedBang();
      expect(((await post.paperTrail.previousVersion()) as PostWithStatus).isPublished()).toBe(
        true,
      );
    });

    it("can read enums in version records written by PT 4", async () => {
      const post = await PostWithStatus.create({ status: "draft" });
      await post.publishedBang();
      const version = (await post.versions.last())!;
      await version.update({
        object_changes: "---\nid:\n- \n- 1\nstatus:\n- draft\n- published\n",
      });
      expect((await version.changeset())!.get("status")).toEqual(["draft", "published"]);
    });

    describe("when storing enum object_changes", () => {
      it("saves the enum value properly in versions object_changes", async () => {
        const post = await createPost();
        await post.publishedBang();
        await post.archivedBang();
        const postVersion = (await post.versions.last())!;
        expect((await postVersion.changeset())!.get("status")).toEqual(["published", "archived"]);
      });
    });

    describe("#save_with_version", () => {
      describe("when passing *args", () => {
        it("passes *args down correctly", async () => {
          const post = await PostWithStatus.create({ status: "draft" });
          await expect(() => post.paperTrail.saveWithVersion({ validate: false })).toChange(
            () => post.versions.count(),
            { by: 1 },
          );
        });
      });

      it("preserves the enum value (and all other attributes)", async () => {
        const post = await PostWithStatus.create({ status: "draft" });
        expect(await post.versions.count()).toBe(1);
        expect(post.status).toBe("draft");
        await post.paperTrail.saveWithVersion();
        expect(await post.versions.count()).toBe(2);
        expect((await post.versions.last())!.get("object")).toContain("status: 0");
        expect(((await post.paperTrail.previousVersion()) as PostWithStatus).status).toBe("draft");
      });
    });
  });
});
