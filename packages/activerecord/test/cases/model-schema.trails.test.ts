import { describe, it, expect, vi } from "vitest";
import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import { Base } from "../../lib/index.js";

import { fixtures } from "../support/use-fixtures.js";
import { assertNoQueriesMatch } from "../../lib/testing/query-assertions.js";

vi.stubEnv("AR_NO_AUTO_SCHEMA", "1");

describe("the async schema load warms the shared cache and replaces a synthesized view", () => {
  fixtures([]);
  it("populates the shared schema cache when loading on a cold cache", async () => {
    class Post extends Base {
      declare title: string;
      static {
        this.attribute("id", "integer");
        this.attribute("title", "string");
        this.attribute("body", "text");
        this.attribute("declared_field", "string", { default: "v" });
      }
    }
    const conn = await Post.leaseConnection();
    await conn.schemaCache.clearDataSourceCacheBang("posts");
    const reflection = conn.pool.schemaReflection;
    expect(reflection.loadedCache?.getCachedColumnsHash("posts")).toBeUndefined();

    await Post.create({ title: "hello", body: "b" });

    expect(reflection.loadedCache?.getCachedColumnsHash("posts")).toBeDefined();
  });

  it("a warm-cache load invalidates a columnNames memo taken off the synthesized fallback", async () => {
    class Post extends Base {
      declare title: string;
      static {
        this.attribute("id", "integer");
        this.attribute("title", "string");
        this.attribute("body", "text");
        this.attribute("declared_field", "string", { default: "v" });
      }
    }
    const conn = await Post.leaseConnection();
    await conn.schemaCache.clearDataSourceCacheBang("posts");

    const cold = Post.columnNames();
    expect(cold).not.toContain("tags_count");

    await Post.loadSchema();
    expect(Post.columnNames()).toContain("tags_count");
  });

  it("a warm-cache load invalidates a columnDefaults memo taken off the synthesized fallback", async () => {
    class Post extends Base {
      declare title: string;
      static {
        this.attribute("id", "integer");
        this.attribute("title", "string");
        this.attribute("body", "text");
        this.attribute("declared_field", "string", { default: "v" });
      }
    }
    const conn = await Post.leaseConnection();
    await conn.schemaCache.clearDataSourceCacheBang("posts");

    const cold = Post.columnDefaults;
    expect(Object.keys(cold)).not.toContain("tags_count");

    await Post.loadSchema();
    expect(Object.keys(Post.columnDefaults)).toContain("tags_count");
  });

  it("a second save on a cold-cache declared-attribute model issues no schema-introspection query", async () => {
    class Post extends Base {
      declare title: string;
      static {
        this.attribute("id", "integer");
        this.attribute("title", "string");
        this.attribute("body", "text");
        this.attribute("declared_field", "string", { default: "v" });
      }
    }
    const conn = await Post.leaseConnection();
    await conn.schemaCache.clearDataSourceCacheBang("posts");

    const post = await Post.create({ title: "first", body: "b" });
    post.title = "second";
    await assertNoQueriesMatch(
      /pragma_table_info|PRAGMA table_info|information_schema/i,
      { includeSchema: true },
      async () => {
        await post.save();
      },
    );
  });
});

describe("a sequence lookup in flight does not overwrite a later writer", () => {
  fixtures([]);
  it("keeps a sequence name set while resetSequenceName is pending", async () => {
    class Post extends Base {}
    const pending = Post.resetSequenceName();
    Post.sequenceName = "posts_nonstd_seq";
    await pending;

    expect(await Post.sequenceName).toBe("posts_nonstd_seq");
  });

  it("asks the adapter again after a lookup that answered nil", async () => {
    class Post extends Base {}
    const withConnection = vi.spyOn(Post, "withConnection").mockResolvedValue(null);
    try {
      expect(await Post.sequenceName).toBeNull();
      expect(await Post.sequenceName).toBeNull();
      expect(withConnection).toHaveBeenCalledTimes(2);
    } finally {
      withConnection.mockRestore();
    }
  });

  it("memoizes the name a lookup answered", async () => {
    class Post extends Base {}
    const withConnection = vi.spyOn(Post, "withConnection").mockResolvedValue("posts_id_seq");
    try {
      expect(await Post.sequenceName).toBe("posts_id_seq");
      expect(await Post.sequenceName).toBe("posts_id_seq");
      expect(withConnection).toHaveBeenCalledTimes(1);
    } finally {
      withConnection.mockRestore();
    }
  });

  it("retries after a lookup that rejected", async () => {
    class Post extends Base {}
    const withConnection = vi
      .spyOn(Post, "withConnection")
      .mockRejectedValueOnce(new Error("connection lost"));
    try {
      await expect(Post.sequenceName).rejects.toThrow("connection lost");
      await expect(Post.sequenceName).resolves.toEqual(await Post.resetSequenceName());
    } finally {
      withConnection.mockRestore();
    }
  });

  it("keeps a sequence name set before a pending lookup rejects", async () => {
    class Post extends Base {}
    const withConnection = vi
      .spyOn(Post, "withConnection")
      .mockRejectedValueOnce(new Error("connection lost"));
    try {
      const pending = Post.resetSequenceName();
      Post.sequenceName = "posts_nonstd_seq";
      await expect(pending).rejects.toThrow("connection lost");

      expect(await Post.sequenceName).toBe("posts_nonstd_seq");
    } finally {
      withConnection.mockRestore();
    }
  });

  it("drops a lookup made for the previous table name", async () => {
    class Post extends Base {}
    const pending = Post.resetSequenceName();
    Post.tableName = "comments";
    await pending;

    expect(Object.getOwnPropertyDescriptor(Post, "_sequenceName")!.value).toBeNull();
  });
});

describe("table_name of a class whose class path is pending", () => {
  it("answers nil for an abstract class", () => {
    defineConstants([[() => ({}), "PendingRecord", "PendingEngine::PendingRecord"]]);
    class PendingRecord extends Base {
      static {
        this.abstractClass = true;
      }
    }
    class PendingBlob extends PendingRecord {}

    expect(PendingRecord.tableName).toBeNull();
    expect(PendingBlob.tableName).toBe("pending_blobs");
  });
});
