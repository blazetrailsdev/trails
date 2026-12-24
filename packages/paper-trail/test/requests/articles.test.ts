import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { PaperTrail } from "@blazetrails/paper-trail";
import { describeWithVersioning } from "@blazetrails/paper-trail/vitest";
import { Article } from "../dummy-app/app/models.js";
import { FFaker } from "../support/ffaker.js";
import { teardown } from "../support/teardown.js";

interface ArticlesManagementTest {
  articlesPath(): string;
}
class ArticlesManagementTest extends IntegrationTest {}

describe("Articles management", () => {
  useTransactionalFixtures();

  let t: ArticlesManagementTest;
  let validParams: Record<string, unknown>;

  beforeEach(async ({ task }) => {
    t = new ArticlesManagementTest(task.name);
    await t.beforeSetup();
    validParams = { article: { title: "Doh", content: FFaker.Lorem.sentence() } };
  });

  afterEach(async () => {
    await teardown(t);
  });

  describe("with versioning disabled", () => {
    it("expect(PaperTrail).not_to be_enabled", () => {
      expect(PaperTrail.isEnabled()).toBeFalsy();
    });

    it("does not create a version", async () => {
      expect(PaperTrail.request().isEnabled()).toBeTruthy();
      await expect(() => t.post(t.articlesPath(), { params: validParams })).not.toChange(() =>
        PaperTrail.Version.count(),
      );
    });
  });

  describeWithVersioning(() => {
    describe("when `current_user` method returns a `String`", () => {
      it("sets that value as the `whodunnit`", async () => {
        await expect(() => t.post(t.articlesPath(), { params: validParams })).toChange(
          () => PaperTrail.Version.count(),
          { by: 1 },
        );
        const article = (await Article.last())!;
        expect(article.title).toBe("Doh");
        expect((await article.versions.last())!.whodunnit).toBe("foobar");
      });
    });
  });
});
