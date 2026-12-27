import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { BaseProp, PropMergeable } from "../../lib/index.js";
import type { PropBlock, PropOptions } from "../../lib/base-prop.js";
import type { MergeableState } from "../../lib/prop-mergeable.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, prepend, type Included } from "@blazetrails/ruby-compat/include";

describe("InertiaRails::PropMergeable", () => {
  interface TestClass extends Included<typeof PropMergeable>, MergeableState {}
  class TestClass extends BaseProp {
    static {
      prepend(this, PropMergeable);
    }

    constructor(props: PropOptions = {}, block: PropBlock | null = null) {
      super(block);
      if (props.deepMerge && props.merge) {
        throw new ArgumentError("Cannot set both `deep_merge` and `merge` to true");
      }
      this._deepMerge = (props.deepMerge as boolean) ?? false;
      this._merge = props.merge || this._deepMerge;
      this.matchOn = props.matchOn == null ? null : ([props.matchOn].flat() as string[]);
      this.appendsAtPaths = [];
      this.prependsAtPaths = [];
      this._append = true;
      if ("append" in props) this.append(props.append);
      if ("prepend" in props) this.prepend(props.prepend);
    }
  }
  describe("#initialize", () => {
    it("raises ArgumentError when both deep_merge and merge are true", () => {
      expect(() => {
        new TestClass({ deepMerge: true, merge: true });
      }).toThrow(new ArgumentError("Cannot set both `deep_merge` and `merge` to true"));
    });

    describe("default values", () => {
      it("sets default values correctly", () => {
        const instance = new TestClass();
        expect(instance.isDeepMerge()).toBe(false);
        expect(instance.isMerge()).toBe(false);
        expect(instance.matchOn).toBeNull();
        expect(instance.appendsAtPaths).toEqual([]);
        expect(instance.prependsAtPaths).toEqual([]);
      });

      it("sets merge to true when deep_merge is true", () => {
        const instance = new TestClass({ deepMerge: true });
        expect(instance.isDeepMerge()).toBe(true);
        expect(instance.isMerge()).toBe(true);
      });
    });

    describe("match_on handling", () => {
      it("converts string match_on to array", () => {
        const instance = new TestClass({ matchOn: "id" });
        expect(instance.matchOn).toEqual(["id"]);
      });

      it("keeps array match_on as array", () => {
        const instance = new TestClass({ matchOn: ["id", "slug"] });
        expect(instance.matchOn).toEqual(["id", "slug"]);
      });

      it("handles nil match_on", () => {
        const instance = new TestClass({ matchOn: null });
        expect(instance.matchOn).toBeNull();
      });
    });

    describe("append handling", () => {
      describe("with boolean values", () => {
        it("sets append flag to true", () => {
          const instance = new TestClass({ merge: true, append: true });
          expect(instance.isAppendsAtRoot()).toBe(true);
          expect(instance.isPrependsAtRoot()).toBe(false);
        });

        it("sets append flag to false when merge is false", () => {
          const instance = new TestClass({ merge: false, append: true });
          expect(instance.isAppendsAtRoot()).toBe(false);
          expect(instance.isPrependsAtRoot()).toBe(false);
        });

        it("sets append flag to false", () => {
          const instance = new TestClass({ merge: true, append: false });
          expect(instance.isAppendsAtRoot()).toBe(false);
          expect(instance.isPrependsAtRoot()).toBe(true);
        });
      });

      describe("with string paths", () => {
        it("adds string path to appends_at_paths", () => {
          const instance = new TestClass({ merge: true, append: "items" });
          expect(instance.appendsAtPaths).toContain("items");
          expect(instance.prependsAtPaths).toBeEmpty();
        });

        it("adds match_on when provided", () => {
          const instance = new TestClass({ merge: true, append: { items: null, products: "id" } });
          expect(instance.matchOn).toContainExactly("products.id");
        });
      });

      describe("with array paths", () => {
        it("adds all paths from array to appends_at_paths", () => {
          const instance = new TestClass({ merge: true, append: ["items", "products"] });
          expect(instance.appendsAtPaths).toInclude("items", "products");
          expect(instance.prependsAtPaths).toBeEmpty();
        });
      });

      describe("with hash paths", () => {
        it("adds keys as paths and creates match_on patterns", () => {
          const instance = new TestClass({
            merge: true,
            append: { items: "id", products: "slug" },
          });
          expect(instance.appendsAtPaths).toInclude("items", "products");
          expect(instance.matchOn).toInclude("items.id", "products.slug");
        });

        it("handles hash with nil values", () => {
          const instance = new TestClass({
            merge: true,
            append: { items: null, products: "slug" },
          });
          expect(instance.appendsAtPaths).toInclude("items", "products");
          expect(instance.matchOn).toContain("products.slug");
          expect(instance.matchOn).not.toContain("items.");
        });

        it("initializes match_on when not previously set", () => {
          const instance = new TestClass();
          instance.append({ items: "id" });
          expect(instance.matchOn).toContain("items.id");
        });
      });
    });

    describe("prepend handling", () => {
      describe("with boolean values", () => {
        it("sets append flag to false when prepend is true", () => {
          const instance = new TestClass({ merge: true, prepend: true });
          expect(instance.isAppendsAtRoot()).toBe(false);
          expect(instance.isPrependsAtRoot()).toBe(true);
        });

        it("sets append flag to true when prepend is false", () => {
          const instance = new TestClass({ merge: true, prepend: false });
          expect(instance.isAppendsAtRoot()).toBe(true);
          expect(instance.isPrependsAtRoot()).toBe(false);
        });
      });

      describe("with string paths", () => {
        it("adds string path to prepends_at_paths", () => {
          const instance = new TestClass({ merge: true, prepend: "items" });
          expect(instance.prependsAtPaths).toContain("items");
          expect(instance.appendsAtPaths).toBeEmpty();
        });

        it("adds match_on when provided", () => {
          const instance = new TestClass({ merge: true, prepend: "items" });
          instance.prepend("products", { matchOn: "id" });
          expect(instance.matchOn).toContain("products.id");
        });
      });

      describe("with array paths", () => {
        it("adds all paths from array to prepends_at_paths", () => {
          const instance = new TestClass({ merge: true, prepend: ["items", "products"] });
          expect(instance.prependsAtPaths).toInclude("items", "products");
          expect(instance.appendsAtPaths).toBeEmpty();
        });
      });

      describe("with hash paths", () => {
        it("adds keys as paths and creates match_on patterns", () => {
          const instance = new TestClass({
            merge: true,
            prepend: { items: "id", products: "slug" },
          });
          expect(instance.prependsAtPaths).toInclude("items", "products");
          expect(instance.matchOn).toInclude("items.id", "products.slug");
        });

        it("handles hash with nil values", () => {
          const instance = new TestClass({
            merge: true,
            prepend: { items: null, products: "slug" },
          });
          expect(instance.prependsAtPaths).toInclude("items", "products");
          expect(instance.matchOn).toContain("products.slug");
          expect(instance.matchOn).not.toContain("items.");
        });
      });
    });
  });

  describe("state query methods", () => {
    describe("#merges_at_root?", () => {
      it("returns false when merge is false", () => {
        const instance = new TestClass({ merge: false, append: "items" });
        expect(instance.isMergesAtRoot()).toBe(false);
      });

      it("returns true when no paths are configured and merge is true", () => {
        const instance = new TestClass({ merge: true });
        expect(instance.isMergesAtRoot()).toBe(true);
      });

      it("returns false when append paths are configured", () => {
        const instance = new TestClass({ merge: true, append: "items" });
        expect(instance.isMergesAtRoot()).toBe(false);
      });

      it("returns false when prepend paths are configured", () => {
        const instance = new TestClass({ merge: true, prepend: "items" });
        expect(instance.isMergesAtRoot()).toBe(false);
      });

      it("returns false when both append and prepend paths are configured", () => {
        const instance = new TestClass({ merge: true, append: "items", prepend: "products" });
        expect(instance.isMergesAtRoot()).toBe(false);
      });
    });

    describe("#appends_at_root?", () => {
      it("returns false when merge? is false", () => {
        const instance = new TestClass({ merge: false });
        expect(instance.isAppendsAtRoot()).toBe(false);
      });

      it("returns false when merge? is true but paths are configured", () => {
        const instance = new TestClass({ merge: true, append: "items" });
        expect(instance.isAppendsAtRoot()).toBe(false);
      });

      it("returns true when merge? is true and no paths configured and append is true", () => {
        const instance = new TestClass({ merge: true, append: true });
        expect(instance.isAppendsAtRoot()).toBe(true);
      });

      it("returns false when append is explicitly false", () => {
        const instance = new TestClass({ merge: true, append: false });
        expect(instance.isAppendsAtRoot()).toBe(false);
      });
    });

    describe("#prepends_at_root?", () => {
      it("returns false when merge? is false", () => {
        const instance = new TestClass({ merge: false });
        expect(instance.isPrependsAtRoot()).toBe(false);
      });

      it("returns false when merge? is true but paths are configured", () => {
        const instance = new TestClass({ merge: true, prepend: "items" });
        expect(instance.isPrependsAtRoot()).toBe(false);
      });

      it("returns true when merge? is true and no paths configured and append is false", () => {
        const instance = new TestClass({ merge: true, append: false });
        expect(instance.isPrependsAtRoot()).toBe(true);
      });

      it("returns false when prepend sets append to true", () => {
        const instance = new TestClass({ merge: true, prepend: false });
        expect(instance.isPrependsAtRoot()).toBe(false);
      });
    });
  });

  describe("complex path handling", () => {
    it("handles mixed append/prepend configurations", () => {
      const instance = new TestClass({
        merge: true,
        append: ["items", "categories"],
        prepend: "featured_products",
      });
      expect(instance.appendsAtPaths).toInclude("items", "categories");
      expect(instance.prependsAtPaths).toContain("featured_products");
      expect(instance.isMergesAtRoot()).toBe(false);
    });

    it("handles nested path configurations with match_on", () => {
      const instance = new TestClass({
        append: { "users.posts": "id", "users.comments": "created_at" },
      });
      expect(instance.appendsAtPaths).toInclude("users.posts", "users.comments");
      expect(instance.matchOn).toInclude("users.posts.id", "users.comments.created_at");
    });

    it("accumulates match_on patterns from multiple configurations", () => {
      const instance = new TestClass({
        matchOn: ["existing"],
        append: { items: "id" },
        prepend: { products: "slug" },
      });
      expect(instance.matchOn).toInclude("existing", "items.id", "products.slug");
    });
  });

  describe("string interpolation for match_on patterns", () => {
    it("correctly formats path.match_on patterns", () => {
      const instance = new TestClass({ merge: true, append: { "users.posts": "id" } });
      expect(instance.matchOn).toContain("users.posts.id");
    });

    it("handles complex nested paths", () => {
      const instance = new TestClass({ append: { "api.v1.users.posts": "uuid" } });
      expect(instance.matchOn).toContain("api.v1.users.posts.uuid");
    });

    it("handles special characters in paths", () => {
      const instance = new TestClass({ append: { "user-data_items": "item-id" } });
      expect(instance.matchOn).toContain("user-data_items.item-id");
    });
  });

  describe("edge cases", () => {
    it("handles empty arrays", () => {
      const instance = new TestClass({ merge: true, append: [], prepend: [] });
      expect(instance.appendsAtPaths).toBeEmpty();
      expect(instance.prependsAtPaths).toBeEmpty();
      expect(instance.isMergesAtRoot()).toBe(true);
    });

    it("handles empty hashes", () => {
      const instance = new TestClass({ merge: true, append: {}, prepend: {} });
      expect(instance.appendsAtPaths).toBeEmpty();
      expect(instance.prependsAtPaths).toBeEmpty();
      expect(instance.matchOn).toBeEmpty();
    });

    it("handles numeric paths converted to strings", () => {
      const instance = new TestClass({ merge: true, append: { 123: "id" } });
      expect(instance.appendsAtPaths).toContain("123");
      expect(instance.matchOn).toContain("123.id");
    });

    it("handles symbol paths converted to strings", () => {
      const instance = new TestClass({ merge: true, append: { items: "id" } });
      expect(instance.appendsAtPaths).toContain("items");
      expect(instance.matchOn).toContain("items.id");
    });
  });

  describe("interaction with superclass", () => {
    class TestClassWithSuper extends BaseProp {
      static {
        include(this, PropMergeable);
      }
      superCalled: boolean;
      constructor() {
        super();
        this.superCalled = true;
      }
    }
    it("calls super in initialization", () => {
      const instance = new TestClassWithSuper();
      expect(instance.superCalled).toBe(true);
    });
  });
});
