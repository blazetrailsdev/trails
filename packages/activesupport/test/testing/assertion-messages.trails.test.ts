import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";
import {
  assertEmpty,
  assertNil,
  assertNotPredicate,
  assertNotSame,
  assertPredicate,
  assertSame,
} from "../../lib/testing/assertions.js";

describe("assertion messages", () => {
  it("renders a value as mu_pp does", () => {
    expect(() => assertNil([])).toThrow("Expected [] to be nil.");
    expect(() => assertEmpty(["a"])).toThrow('Expected ["a"] to be empty.');
    const hash = new Hash<string, number>();
    hash.set("a", 1);
    expect(() => assertEmpty(hash)).toThrow('Expected {"a"=>1} to be empty.');
  });

  it("formats no value when the assertion passes", () => {
    let inspected = 0;
    class Post {
      inspect(): string {
        inspected += 1;
        return "#<Post>";
      }
    }
    const post = new Post();
    assertPredicate(post, () => true);
    assertNotPredicate(post, () => false);
    assertSame(post, post);
    assertNotSame(post, new Post());
    assertEmpty(Object.create(null));
    expect(inspected).toBe(0);
    expect(() => assertPredicate(post, () => false)).toThrow(
      "Expected #<Post> to satisfy the predicate",
    );
  });
});
