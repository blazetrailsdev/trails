import { beforeEach, describe, expect, it } from "vitest";
import { Integrations } from "@blazetrails/state-machines";
import { ActiveRecord } from "@blazetrails/state-machines-activerecord";
import { Post, createPostsTable } from "./files/models/post.js";
import { useModels } from "./test-helper.js";

useModels();

describe("ModelTest", () => {
  beforeEach(async () => {
    await createPostsTable();
  });

  it("should have draft state in defaut machine", () => {
    expect(new Post().state).toEqual("draft");
  });

  it("should have the correct integration", () => {
    expect(Integrations.match(Post)).toEqual(ActiveRecord);
  });
});
