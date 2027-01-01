import type { CollectionProxy } from "@blazetrails/activerecord";
import { constantize, include } from "@blazetrails/activesupport";
import type {} from "@blazetrails/vitest-matchers";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { describe, expect, it } from "vitest";
import { Discard } from "../../lib/discard.js";
import { include as includeMacro } from "../../lib/model-macros.js";
import { abortCallback, DiscardRecord } from "../support/discard-record.js";
import { useTransactions, withModel } from "../support/with-model.js";

describe("Discard", () => {
  it("answers its version and its constants by name", () => {
    expect(Discard.VERSION).toBe("2.0.0");
    expect(constantize("Discard::Model")).toBe(Discard.Model);
    expect(constantize("Discard::RecordNotDiscarded")).toBe(Discard.RecordNotDiscarded);
  });

  it("names the class of an error raised without a message", () => {
    const error = new Discard.RecordNotDiscarded();
    expect(error).toBeInstanceOf(Discard.DiscardError);
    expect(error.message).toBe("Discard::RecordNotDiscarded");
    expect(error.record).toBeNull();
  });

  it.each([[], [null], [undefined], ["Discard::Model"]])(
    "types nothing for an include of something else than its model",
    (...args: unknown[]) => {
      expect(includeMacro(args, { calls: [args], partialCalls: [args] })).toEqual({});
    },
  );
});

describe("Discard::Model", () => {
  useTransactions();

  class Post extends DiscardRecord {
    declare title: string;

    static {
      include(this, Discard.Model);
      this.beforeDiscard(":keepPinned");
    }

    keepPinned(): void {
      if (this.title === "pinned") abortCallback();
    }
  }
  withModel(Post, (t) => {
    t.string("title");
    t.datetime("discarded_at");
    t.timestamps({ null: false });
  });

  class Comment extends DiscardRecord {
    static {
      include(this, Discard.Model);
    }
  }
  withModel(Comment, (t) => {
    t.belongsTo("user");
    t.datetime("discarded_at");
    t.timestamps({ null: false });
  });

  class User extends DiscardRecord {
    declare comments: CollectionProxy<Comment>;
    failing = false;

    static {
      include(this, Discard.Model);
      this.hasMany("comments");
      this.afterDiscard(async (user) => {
        await user.comments.discardAll();
        if (user.failing) throw new RuntimeError("boom");
      });
    }
  }
  withModel(User, (t) => {
    t.datetime("discarded_at");
    t.timestamps({ null: false });
  });

  it("answers the discarded records from discard_all", async () => {
    const posts = [
      await Post.createBang({ title: "one" }),
      await Post.createBang({ title: "two" }),
    ];
    await Post.createBang({ title: "gone", discarded_at: "2017-01-01" });
    expect(await Post.discardAll()).toContainExactly(...posts);
  });

  it("stops discard_all! at the record that cannot be discarded", async () => {
    const pinned = await Post.createBang({ title: "pinned" });
    await expect(Post.discardAllBang()).rejects.toThrow(
      new Discard.RecordNotDiscarded("Failed to discard the record", pinned),
    );
    await Post.discardAll();
    expect(await Post.kept()).toEqual([pinned]);
  });

  it("gives each model its own discard_column", () => {
    class Draft extends Post {
      static {
        this.discardColumn = "deleted_at";
      }
    }
    expect(Draft.discardColumn).toBe("deleted_at");
    expect(Post.discardColumn).toBe("discarded_at");
  });

  it("discards an association from an async after_discard, and undoes both when it raises", async () => {
    const user = await User.createBang();
    const comment = await user.comments.createBang();

    user.failing = true;
    await expect(user.discard()).rejects.toThrow("boom");
    await user.reload();
    expect(user.isDiscarded()).toBe(false);
    expect((await Comment.find(comment.id)).isDiscarded()).toBe(false);

    user.failing = false;
    expect(await user.discard()).toBe(true);
    expect((await Comment.find(comment.id)).isDiscarded()).toBe(true);
  });
});
