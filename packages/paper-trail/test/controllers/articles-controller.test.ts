import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { PaperTrail } from "@blazetrails/paper-trail";
import { ArticlesController } from "../dummy-app/app/controllers/articles-controller.js";
import type { Article } from "../dummy-app/app/models.js";
import { FFaker } from "../support/ffaker.js";
import { teardown } from "../support/teardown.js";

class ArticlesControllerTest extends ControllerTestCase {
  static {
    this.tests(ArticlesController);
  }
}

describe("ArticlesController", () => {
  useTransactionalFixtures();

  let tc: ArticlesControllerTest;

  beforeEach(async ({ task }) => {
    tc = new ArticlesControllerTest(task.name);
    await tc.beforeSetup();
  });

  afterEach(async () => {
    await teardown(tc);
  });

  describe("PaperTrail.request.enabled?", () => {
    describe("when PaperTrail.enabled? == true", () => {
      beforeEach(() => {
        PaperTrail.enabled = true;
      });

      afterEach(() => {
        PaperTrail.enabled = false;
      });

      it("returns true", async () => {
        expect(PaperTrail.isEnabled()).toBe(true);
        await tc.post("create", {
          params: { article: { title: "Doh", content: FFaker.Lorem.sentence() } },
        });
        expect(tc.assigns("article")).not.toBeNull();
        expect(PaperTrail.request().isEnabled()).toBe(true);
        expect(await (tc.assigns("article") as Article).versions.length()).toBe(1);
      });
    });

    describe("when PaperTrail.enabled? == false", () => {
      it("returns false", async () => {
        expect(PaperTrail.isEnabled()).toBe(false);
        await tc.post("create", {
          params: { article: { title: "Doh", content: FFaker.Lorem.sentence() } },
        });
        expect(PaperTrail.request().isEnabled()).toBe(false);
        expect(await (tc.assigns("article") as Article).versions.length()).toBe(0);
      });
    });
  });
});
