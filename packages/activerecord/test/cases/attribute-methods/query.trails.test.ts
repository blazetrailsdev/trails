import { describe, it, expect } from "vitest";
import { BigDecimal, Duration } from "@blazetrails/activesupport";
import { Complex } from "@blazetrails/ruby-compat/complex";
import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { Base } from "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";

fixtures({});

describe("QueryTest", () => {
  it("query attribute returns false for nil", () => {
    class Post extends Base {
      static {
        this.attribute("published", "boolean");
      }
    }
    const p = new Post({});
    expect(p.queryAttribute("published")).toBe(false);
  });

  it("query attribute returns true for true", () => {
    class Post extends Base {
      static {
        this.attribute("published", "boolean");
      }
    }
    const p = new Post({ published: true });
    expect(p.queryAttribute("published")).toBe(true);
  });

  it("query attribute returns false for false", () => {
    class Post extends Base {
      static {
        this.attribute("published", "boolean");
      }
    }
    const p = new Post({ published: false });
    expect(p.queryAttribute("published")).toBe(false);
  });

  it("query attribute returns false for zero integer", () => {
    class Post extends Base {
      static {
        this.attribute("views", "integer");
      }
    }
    const p = new Post({ views: 0 });
    expect(p.queryAttribute("views")).toBe(false);
  });

  it("query attribute returns true for non-zero integer", () => {
    class Post extends Base {
      static {
        this.attribute("views", "integer");
      }
    }
    const p = new Post({ views: 5 });
    expect(p.queryAttribute("views")).toBe(true);
  });

  it("query attribute returns false for zero bigint", () => {
    class Post extends Base {
      static {
        this.attribute("score", "big_integer");
      }
    }
    const p = new Post({ score: 0n });
    expect(p.queryAttribute("score")).toBe(false);
  });

  it("query attribute returns true for non-zero bigint", () => {
    class Post extends Base {
      static {
        this.attribute("score", "big_integer");
      }
    }
    const p = new Post({ score: 2n ** 62n });
    expect(p.queryAttribute("score")).toBe(true);
  });

  it("query attribute respects overridden getter", () => {
    class Post extends Base {
      static {
        this.attribute("views", "integer");
      }
      get views() {
        return 42;
      }
    }
    const p = new Post({ views: 0 });
    expect(p.queryAttribute("views")).toBe(true);
  });

  it("_query_attribute uses _readAttribute bypassing getter", () => {
    class Post extends Base {
      static {
        this.attribute("views", "integer");
      }
      get views() {
        return 42;
      }
    }
    const p = new Post({ views: 0 });
    expect(p.queryAttribute("views")).toBe(true);
    expect(p._queryAttribute("views")).toBe(false);
  });
  it("the ? suffix pattern generates a reader proxying to attribute?", () => {
    class Post extends Base {
      static {
        this.attribute("published", "boolean");
      }
    }
    Post.defineAttributeMethods();
    const p = new Post({}) as Post & Record<string, unknown>;
    expect(p.hasPublished).toBe(false);
    p.published = true;
    expect(p.hasPublished).toBe(true);
    p.published = false;
    expect(p.hasPublished).toBe(false);
  });

  it.each([
    ["a", true],
    ["12", true],
    ["0", false],
    ["f", false],
    ["off", false],
    ["", false],
    [" ", false],
  ])("query attribute reads a binary %j with no type as its text", (text, expected) => {
    class Post extends Base {
      get utf8() {
        return text;
      }
      get binary() {
        return new TextEncoder().encode(text);
      }
    }
    const p = new Post({});
    expect(p.queryAttribute("utf8")).toBe(expected);
    expect(p.queryAttribute("binary")).toBe(expected);
  });

  it.each([
    ["BigDecimal 0", new BigDecimal("0"), false, false],
    ["BigDecimal 0.5", new BigDecimal("0.5"), true, false],
    ["BigDecimal 1.5", new BigDecimal("1.5"), true, true],
    ["Rational 0", new Rational(0, 1), false, false],
    ["Rational 1/2", new Rational(1, 2), true, false],
    ["Float 0.0", rbDbl2num(0), false, false],
    ["Float 2.0", rbDbl2num(2), true, true],
  ])("query attribute reads %s as a Numeric", (_name, value, typed, untyped) => {
    class Post extends Base {
      static {
        this.attribute("typed", "decimal");
      }
      get typed() {
        return value;
      }
      get untyped() {
        return value;
      }
    }
    const p = new Post({});
    expect(p.queryAttribute("typed")).toBe(typed);
    expect(p.queryAttribute("untyped")).toBe(untyped);
  });

  it.each([
    ["Duration 0", Duration.seconds(0), false],
    ["Duration 1", Duration.seconds(1), true],
    ["Complex 0", new Complex(0, 0), false],
    ["Complex 0+1i", new Complex(0, 1), true],
  ])("query attribute reads a typed %s through zero?", (_name, value, expected) => {
    class Post extends Base {
      static {
        this.attribute("typed", "decimal");
      }
      get typed() {
        return value;
      }
    }
    expect(new Post({}).queryAttribute("typed")).toBe(expected);
  });

  it("query attribute returns false for a zero decimal", () => {
    class Post extends Base {
      static {
        this.attribute("price", "decimal");
      }
    }
    expect(new Post({ price: "0.0" }).queryAttribute("price")).toBe(false);
    expect(new Post({ price: "0.5" }).queryAttribute("price")).toBe(true);
  });
});
