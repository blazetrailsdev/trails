import { describe, expect, it } from "vitest";
import { Kaminari } from "../../lib/index.js";

describe("ConfigurationTest", () => {
  describe("default_per_page", () => {
    it("by default", () => {
      expect(Kaminari.config().defaultPerPage).toBe(25);
    });
    it("configured via config block", () => {
      try {
        Kaminari.configure((c) => (c.defaultPerPage = 17));
        expect(Kaminari.config().defaultPerPage).toBe(17);
      } finally {
        Kaminari.configure((c) => (c.defaultPerPage = 25));
      }
    });
  });

  describe("max_per_page", () => {
    it("by default", () => {
      expect(Kaminari.config().maxPerPage).toBeNull();
    });
    it("configure via config block", () => {
      try {
        Kaminari.configure((c) => (c.maxPerPage = 100));
        expect(Kaminari.config().maxPerPage).toBe(100);
      } finally {
        Kaminari.configure((c) => (c.maxPerPage = null));
      }
    });
  });

  describe("window", () => {
    it("by default", () => {
      expect(Kaminari.config().window).toBe(4);
    });
  });

  describe("outer_window", () => {
    it("by default", () => {
      expect(Kaminari.config().outerWindow).toBe(0);
    });
  });

  describe("left", () => {
    it("by default", () => {
      expect(Kaminari.config().left).toBe(0);
    });
  });

  describe("right", () => {
    it("by default", () => {
      expect(Kaminari.config().right).toBe(0);
    });
  });

  describe("param_name", () => {
    it("by default", () => {
      expect(Kaminari.config().paramName).toBe("page");
    });
    it("configured via config block", () => {
      try {
        Kaminari.configure((c) => (c.paramName = () => "test"));
        expect(Kaminari.config().paramName).toBe("test");
      } finally {
        Kaminari.configure((c) => (c.paramName = "page"));
      }
    });
  });

  describe("max_pages", () => {
    it("by default", () => {
      expect(Kaminari.config().maxPages).toBeNull();
    });
    it("configure via config block", () => {
      try {
        Kaminari.configure((c) => (c.maxPages = 5));
        expect(Kaminari.config().maxPages).toBe(5);
      } finally {
        Kaminari.configure((c) => (c.maxPages = null));
      }
    });
  });

  describe("params_on_first_page", () => {
    it("by default", () => {
      expect(Kaminari.config().paramsOnFirstPage).toBe(false);
    });
    it("configure via config block", () => {
      try {
        Kaminari.configure((c) => (c.paramsOnFirstPage = true));
        expect(Kaminari.config().paramsOnFirstPage).toBe(true);
      } finally {
        Kaminari.configure((c) => (c.paramsOnFirstPage = false));
      }
    });
  });
});
