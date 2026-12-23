import { describe, it } from "vitest";
import { Relation } from "../../../lib/relation.js";
import { relationClassFor } from "../../../lib/relation/delegation.js";
import { Post } from "../../models/post.js";

const PerModelRelation = relationClassFor.call(Relation, Post);

describe("relation construction hot path", () => {
  it("new (shared Relation)", async ({ bench }) => {
    await bench("new (shared Relation)", () => {
      void new (Relation as unknown as new (m: unknown) => unknown)(Post);
    }).run();
  });

  it("new (per-model subclass carrier)", async ({ bench }) => {
    await bench("new (per-model subclass carrier)", () => {
      void new PerModelRelation(Post);
    }).run();
  });
});
