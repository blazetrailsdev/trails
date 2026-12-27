import { describe, expect, it } from "vitest";
import "../test-helper.js";
import { JSON } from "@blazetrails/ruby-compat/json";
import { BigIntegers } from "../../lib/index.js";

describe("InertiaRails::BigIntegers", () => {
  it("wraps only integers outside the safe range", () => {
    const big = 900719925474099988n;
    const marker = { $bigint: "900719925474099988" };
    expect(
      BigIntegers.encode({
        boundary: 2 ** 53 - 1,
        justOver: 2n ** 53n,
        negative: -big,
        list: [big],
      }),
    ).toEqual({
      boundary: 9_007_199_254_740_991,
      justOver: { $bigint: "9007199254740992" },
      negative: { $bigint: "-900719925474099988" },
      list: [marker],
    });
  });

  it("looks inside objects, including objects a custom as_json returns", () => {
    const big = 900719925474099988n;
    const author = new (class {
      declare id: unknown;
      constructor(id: unknown = null) {
        this.id = id;
      }
    })(big);
    class Post {
      declare id: unknown;
      declare author: unknown;
      constructor(id: unknown = null, author: unknown = null) {
        this.id = id;
        this.author = author;
      }
      asJson(..._args: unknown[]) {
        return { id: this.id, author: this.author };
      }
    }
    const serialized = BigIntegers.encode({ post: new Post(big, author) });
    const marker = { $bigint: "900719925474099988" };
    expect(serialized).toEqual({ post: { id: marker, author: { id: marker } } });
  });

  it("looks inside JSON fragments", () => {
    const big = 900719925474099988n;
    const marker = { $bigint: "900719925474099988" };
    expect(BigIntegers.encode({ chart: new JSON.Fragment(`{"id":${big}}`) })).toEqual({
      chart: { id: marker },
    });
  });
});
