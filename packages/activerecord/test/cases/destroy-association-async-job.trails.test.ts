import { describe, expect, it, vi } from "vitest";
import { fixtures } from "../support/use-fixtures.js";
import {
  DestroyAssociationAsyncError,
  DestroyAssociationAsyncJob,
} from "../../lib/destroy-association-async-job.js";
import { Topic } from "../models/topic.js";
import { Reply } from "../models/reply.js";

describe("DestroyAssociationAsyncJob", () => {
  fixtures(["topics"]);

  it("raises when the owner still exists", async () => {
    const topic = (await Topic.first())!;
    await expect(
      new DestroyAssociationAsyncJob().perform({
        ownerModelName: "Topic",
        ownerId: topic.id,
        associationClass: "Reply",
        associationIds: [],
        associationPrimaryKeyColumn: "id",
      }),
    ).rejects.toThrow(DestroyAssociationAsyncError);
  });

  it("destroys each associated record once the owner is gone", async () => {
    const reply = (await Reply.first())!;
    await new DestroyAssociationAsyncJob().perform({
      ownerModelName: "Topic",
      ownerId: -1,
      associationClass: "Reply",
      associationIds: [reply.id],
      associationPrimaryKeyColumn: "id",
    });
    expect(await Reply.findBy({ id: reply.id })).toBeNull();
  });

  it("resolves from its autoload once the feature is required", async () => {
    vi.resetModules();
    const { Base } = await import("../../lib/base.js");
    const { ActiveRecord } = await import("../../lib/namespaces.js");
    const { rbFRequire } = await import("@blazetrails/ruby-compat/load");
    expect(() => Base.destroyAssociationAsyncJob).toThrow(
      "Unable to load destroy_association_async_job: uninitialized constant ActiveRecord::DestroyAssociationAsyncJob",
    );
    await rbFRequire(ActiveRecord.loadPath, "active_record/destroy_association_async_job");
    expect(Base.destroyAssociationAsyncJob).toBe(ActiveRecord.DestroyAssociationAsyncJob);
  });
});
