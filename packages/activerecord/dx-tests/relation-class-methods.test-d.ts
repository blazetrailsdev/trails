import { describe, expectTypeOf, it } from "vitest";
import type { Base, CollectionProxy, Relation, RelationScopes } from "@blazetrails/activerecord";
import type { RelationMethodName } from "@blazetrails/activerecord/relation.js";

describe("RelationMethodName", () => {
  it("names every method a class method of the model cannot replace", () => {
    expectTypeOf<
      Exclude<
        Extract<keyof Relation<Base> | keyof CollectionProxy<Base>, string>,
        RelationMethodName | keyof RelationScopes<Base>
      >
    >().toBeNever();
  });
});
