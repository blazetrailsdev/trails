import { describe, expectTypeOf, it } from "vitest";
import type { Base } from "@blazetrails/activerecord";
import type { CollectionProxy } from "../lib/associations/collection-proxy.js";
import type { Relation, RelationMethodName } from "../lib/relation.js";

describe("RelationMethodName", () => {
  it("names every method a class method of the model cannot replace", () => {
    expectTypeOf<
      Exclude<
        Extract<keyof Relation<Base> | keyof CollectionProxy<Base>, string>,
        RelationMethodName
      >
    >().toBeNever();
  });
});
