import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect } from "vitest";

import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { Base } from "../../lib/index.js";
import { NumericData } from "../models/numeric-data.js";
import { Author } from "../models/author.js";
import { Post } from "../models/post.js";
import { Comment } from "../models/comment.js";
import { Tag } from "../models/tag.js";
import { Tagging } from "../models/tagging.js";

import { fixtures } from "../support/use-fixtures.js";
import "../../lib/associations/collection-proxy.js";
import "../../lib/association-relation.js";

constSet(TopLevel, "Author", Author);
constSet(TopLevel, "Post", Post);
constSet(TopLevel, "Comment", Comment);
constSet(TopLevel, "Tag", Tag);
constSet(TopLevel, "Tagging", Tagging);

class RootedComment extends Comment {
  static override includeRootInJson = true as const;
  declare ["constructor"]: typeof RootedComment;
}

describe("JSON serialization with an include: is sync or awaited", () => {
  fixtures(["authors", "authorAddresses", "posts", "comments", "tags", "taggings"]);

  it("raises when including an unloaded has_many (sync serialization cannot query)", async () => {
    const post = await Post.find(1);
    expect(() => post.asJson({ include: "comments" }).comments).toThrow(/not loaded/);
    expect(() => JSON.stringify(post.asJson({ include: "comments" }))).toThrow(/not loaded/);
    expect(() => post.asJson({ include: "comments" }).title).toThrow(/not loaded/);
  });

  it("without an include the hash is plain (no awaitable contract)", async () => {
    const post = await Post.find(1);
    expect((post.asJson() as { then?: unknown }).then).toBeUndefined();
    expect((post.serializableHash() as { then?: unknown }).then).toBeUndefined();
  });

  it("awaiting loads an unloaded belongs_to and serializes the row", async () => {
    const comment = await Comment.find(1);
    const json = await comment.asJson({ only: ["body"], include: "post" });
    expect((json.post as Record<string, unknown>).title).toBe("Welcome to the weblog");

    const rooted = await comment.becomes(RootedComment).asJson({ only: ["body"], include: "post" });
    const rootKey = Object.keys(rooted)[0];
    expect(Object.keys(rooted).length).toBe(1);
    expect((rooted[rootKey].post as { title: string }).title).toBe("Welcome to the weblog");
  });

  it("awaiting loads unloaded has_many and nested includes", async () => {
    const post = await Post.find(1);
    const json = await post.asJson({
      include: { comments: { only: ["id", "body"], include: { children: { only: ["body"] } } } },
    });
    const comments = json.comments as Array<Record<string, unknown>>;
    const greetings = comments.find((c) => Number(c.id) === 1)!;
    expect(greetings.body).toBe("Thank you for the welcome");
    const children = greetings.children as Array<Record<string, unknown>>;
    expect(children[0].body).toBe("Thank you again for the welcome");
    expect(typeof JSON.stringify(json)).toBe("string");
  });
});

describe("JSON serialization of a float attribute", () => {
  fixtures({});

  it("keeps the point of a whole value", async () => {
    const record = await NumericData.createBang({ temperature: 70, temperature_with_limit: 1.5 });
    await record.reload();
    const json = ActiveSupportJSON.encode(record, {
      only: ["temperature", "temperature_with_limit"],
    });
    expect(json).toBe('{"temperature":70.0,"temperature_with_limit":1.5}');
  });
});

describe("serialization of a column a module included in the class body answers", () => {
  fixtures(["posts"]);

  it("sends the module's method", async () => {
    class Greets {
      title(): string {
        return "module title";
      }
    }
    class GreetingPost extends Post {
      static {
        include(this, Greets);
      }
    }
    class DirectPost extends Base {
      static {
        this.tableName = "posts";
        this.inheritanceColumn = null;
        include(this, Greets);
      }
    }
    for (const klass of [GreetingPost, DirectPost]) {
      await klass.loadSchema();
      const post = new klass();
      post._writeAttribute("title", "stored");
      expect(post.serializableHash()).toMatchObject({ title: "module title" });
    }
  });
});
