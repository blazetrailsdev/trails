import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { Kaminari } from "../../lib/index.js";
import "../test-helper.js";
import { User } from "../fake-app/active-record/models.js";

describe("ConfigurationMethodsTest", () => {
  describe("#default_per_page", () => {
    it("AR::Base should be not polluted by configuration methods", () => {
      expect(Base).not.toRespondTo("paginatesPer");
    });

    it("by default", () => {
      expect(User.page(1).limitValue).toBe(25);
    });

    it("when configuring both on global and model-level", () => {
      Kaminari.configure((c) => (c.defaultPerPage = 50));
      User.paginatesPer(100);

      expect(User.page(1).limitValue).toBe(100);
    });

    it("when configuring multiple times", () => {
      Kaminari.configure((c) => (c.defaultPerPage = 10));
      Kaminari.configure((c) => (c.defaultPerPage = 20));

      expect(User.page(1).limitValue).toBe(20);
    });

    afterEach(() => {
      Kaminari.configure((c) => (c.defaultPerPage = 25));
      User.paginatesPer(null);
    });
  });

  describe("#max_per_page", () => {
    afterEach(() => {
      Kaminari.configure((c) => (c.maxPerPage = null));
      User.maxPaginatesPer(null);
    });

    it("AR::Base should be not polluted by configuration methods", () => {
      expect(Base).not.toRespondTo("maxPaginatesPer");
    });

    it("by default", () => {
      expect(User.page(1).per(1000).limitValue).toBe(1000);
    });

    it("when configuring both on global and model-level", () => {
      Kaminari.configure((c) => (c.maxPerPage = 50));
      User.maxPaginatesPer(100);

      expect(User.page(1).per(1000).limitValue).toBe(100);
    });

    it("when configuring multiple times", () => {
      Kaminari.configure((c) => (c.maxPerPage = 10));
      Kaminari.configure((c) => (c.maxPerPage = 20));

      expect(User.page(1).per(1000).limitValue).toBe(20);
    });
  });

  describe("#max_pages", () => {
    it("AR::Base should be not polluted by configuration methods", () => {
      expect(Base).not.toRespondTo("maxPages");
    });

    beforeEach(async () => {
      for (let count = 0; count < 100; count++) await User.createBang({ name: `User${count}` });
    });

    afterEach(async () => {
      Kaminari.configure((c) => (c.maxPages = null));
      User.maxPages(null);
      await User.deleteAll();
    });

    it("by default", async () => {
      expect(await User.page(1).per(5).totalPages()).toBe(20);
    });

    it("when configuring both on global and model-level", async () => {
      Kaminari.configure((c) => (c.maxPages = 10));
      User.maxPages(15);

      expect(await User.page(1).per(5).totalPages()).toBe(15);
    });

    it("when configuring multiple times", async () => {
      Kaminari.configure((c) => (c.maxPages = 10));
      Kaminari.configure((c) => (c.maxPages = 15));

      expect(await User.page(1).per(5).totalPages()).toBe(15);
    });
  });
});
