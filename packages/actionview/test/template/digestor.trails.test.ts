import { describe, expect, it } from "vitest";

import { Digestor } from "../../lib/digestor.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { DetailsKey } from "../../lib/lookup-context.js";
import { FixtureResolver } from "../../lib/testing/resolvers.js";

describe("Digestor.digest nested dependencies", () => {
  function digest(dependencies: ReadonlyArray<string | ReadonlyArray<string>>) {
    DetailsKey.clear();
    const finder = new LookupContext();
    finder.appendViewPaths([new FixtureResolver({ "posts/show.html.tse": "hello" })]);
    return Digestor.digest({ name: "posts/show", format: "html", finder, dependencies });
  }

  it("joins a nested dependency with the outer separator, as Ruby's Array#join does", () => {
    expect(digest([["a", "b"]])).toBe(digest(["a", "b"]));
  });

  it("still distinguishes a nested dependency from an unrelated one", () => {
    expect(digest([["a", "b"]])).not.toBe(digest([["a", "c"]]));
  });

  it("changes with a partial rendered by a snake_case directory", () => {
    const digest = (body: string) => {
      DetailsKey.clear();
      const finder = new LookupContext();
      finder.appendViewPaths([
        new FixtureResolver({
          "a/show.html.tse": '<%= render "my_things/thing" %>',
          "my-things/_thing.html.tse": body,
        }),
      ]);
      return Digestor.digest({ name: "a/show", format: "html", finder });
    };

    expect(digest("one")).not.toBe(digest("two"));
  });
});
