import { describe, it, expect, afterEach } from "vitest";
import { Base } from "../../lib/base.js";
import { ShardSelector } from "../../lib/middleware/shard-selector.js";
import { HashConfig } from "../../lib/database-configurations/hash-config.js";
import { ambientPoolConfiguration } from "../support/test-adapter.js";
import { TopLevel } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";

class TestRequest {
  readonly method: string;
  constructor(env: Record<string, unknown>) {
    this.method = env["REQUEST_METHOD"] as string;
  }
}
TopLevel.ActionDispatch = { Request: TestRequest } as never;

describe("ShardSelectorTest", () => {
  afterEach(async () => {
    await Base.connectionHandler.clearAllConnectionsBang();
    await Base.connectionHandler.removeConnectionPool("ActiveRecord::Base", { shard: "shard_one" });
  });

  async function setupShards() {
    const dbConfig = new HashConfig("test", "Base", ambientPoolConfiguration());
    await Base.connectionHandler.establishConnection(dbConfig, {
      ownerName: "ActiveRecord::Base",
      role: "writing",
      shard: "shard_one",
    });
  }

  it("middleware locks to shard by default", async () => {
    const middleware = new ShardSelector(
      async () => {
        expect(Base.isShardSwappingProhibited()).toBeTruthy();
        return [200, {}, ["body"]];
      },
      () => "shard_one",
    );
    await setupShards();
    expect(await middleware.call({ REQUEST_METHOD: "GET" })).toEqual([200, {}, ["body"]]);
  });

  it("middleware can turn off lock option", async () => {
    const middleware = new ShardSelector(
      async () => {
        expect(Base.isShardSwappingProhibited()).toBeFalsy();
        return [200, {}, ["body"]];
      },
      () => "shard_one",
      { lock: false },
    );
    await setupShards();
    expect(await middleware.call({ REQUEST_METHOD: "GET" })).toEqual([200, {}, ["body"]]);
  });

  it("middleware can change shards", async () => {
    await setupShards();
    const middleware = new ShardSelector(
      async () => {
        expect(Base.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeTruthy();
        return [200, {}, ["body"]];
      },
      () => "shard_one",
    );
    expect(await middleware.call({ REQUEST_METHOD: "GET" })).toEqual([200, {}, ["body"]]);
  });

  it("middleware can handle string shards", async () => {
    await setupShards();
    const middleware = new ShardSelector(
      async () => {
        expect(Base.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeTruthy();
        return [200, {}, ["body"]];
      },
      () => "shard_one",
    );
    expect(await middleware.call({ REQUEST_METHOD: "GET" })).toEqual([200, {}, ["body"]]);
  });
  it("middleware can do granular database connection switching", async () => {
    const klass = class extends Base {
      static connectedToShard: string | number | undefined;

      static override connectedTo<T>({ shard }: { shard?: string | number }, block: () => T): T {
        this.connectedToShard = shard;
        return block();
      }

      static override prohibitShardSwapping<T>(block: () => T): T {
        return block();
      }

      static override isConnectedTo({
        shard,
      }: {
        role?: string;
        shard?: string | number;
      }): boolean {
        return this.connectedToShard === shard;
      }
    };
    constSet(TopLevel, "ShardSelectorTestModel", klass);
    try {
      const middleware = new ShardSelector(
        async () => {
          expect(Base.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeFalsy();
          expect(klass.isConnectedTo({ role: "writing", shard: "shard_one" })).toBeTruthy();
          return [200, {}, ["body"]];
        },
        () => "shard_one",
        { className: "ShardSelectorTestModel" },
      );

      expect(await middleware.call({ REQUEST_METHOD: "GET" })).toEqual([200, {}, ["body"]]);
      expect(klass.connectedToShard).toBe("shard_one");
    } finally {
      rbModRemoveConst(TopLevel, "ShardSelectorTestModel");
    }
  });
});
