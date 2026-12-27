import type { CollectionProxy, Relation } from "@blazetrails/activerecord";
import { include } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Discard } from "../../lib/discard.js";
import { abortCallback, DiscardRecord, type BulkDiscard } from "../support/discard-record.js";
import { useTransactions, withModel } from "../support/with-model.js";

const reloaded = async <T extends DiscardRecord>(record: T): Promise<T> => await record.reload();

const bulk = (relation: Relation<DiscardRecord>): BulkDiscard => relation as unknown as BulkDiscard;

describe("Discard::Model", () => {
  useTransactions();

  describe("with simple Post model", () => {
    class Post extends DiscardRecord {
      declare title: string;

      static {
        include(this, Discard.Model);
      }
    }
    withModel(Post, (t) => {
      t.string("title");
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    describe("an undiscarded Post", () => {
      let post: Post;

      beforeEach(async () => {
        post = await Post.createBang({ title: "My very first post" });
      });

      it("is included in the default scope", async () => {
        expect(await Post.all()).toEqual([post]);
      });

      it("is included in kept scope", async () => {
        expect(await Post.kept()).toEqual([post]);
      });

      it("is included in undiscarded scope", async () => {
        expect(await Post.undiscarded()).toEqual([post]);
      });

      it("is not included in discarded scope", async () => {
        expect(await Post.discarded()).toEqual([]);
      });

      it("should not be discarded?", async () => {
        expect(post.isDiscarded()).toBe(false);
      });

      it("should be undiscarded?", async () => {
        expect(post.isUndiscarded()).toBe(true);
      });

      it("should be kept?", async () => {
        expect(post.isKept()).toBe(true);
      });

      describe("#discard", () => {
        it("sets discarded_at", async () => {
          await expect(() => post.discard()).toChange(() => post.discarded_at);
        });

        it("sets discarded_at in DB", async () => {
          await expect(() => post.discard()).toChange(
            async () => (await reloaded(post)).discarded_at,
          );
        });
      });

      describe("#discard!", () => {
        it("sets discarded_at", async () => {
          await expect(() => post.discardBang()).toChange(() => post.discarded_at);
        });

        it("sets discarded_at in DB", async () => {
          await expect(() => post.discardBang()).toChange(
            async () => (await reloaded(post)).discarded_at,
          );
        });
      });

      describe("#undiscard", () => {
        it("doesn't change discarded_at", async () => {
          await expect(() => post.undiscard()).not.toChange(() => post.discarded_at);
        });

        it("doesn't change discarded_at in DB", async () => {
          await expect(() => post.undiscard()).not.toChange(
            async () => (await reloaded(post)).discarded_at,
          );
        });

        it("returns false", async () => {
          expect(await post.undiscard()).toBe(false);
        });
      });

      describe("#undiscard!", () => {
        it("raises Discard::RecordNotUndiscarded", async () => {
          await expect(post.undiscardBang()).rejects.toThrow(
            new Discard.RecordNotUndiscarded("An undiscarded record cannot be undiscarded", post),
          );
        });
      });
    });

    describe("discarded Post", () => {
      let post: Post;

      beforeEach(async () => {
        post = await Post.createBang({
          title: "A discarded post",
          discarded_at: Time.parse("2017-01-01"),
        });
      });

      it("is included in the default scope", async () => {
        expect(await Post.all()).toEqual([post]);
      });

      it("is not included in kept scope", async () => {
        expect(await Post.kept()).toEqual([]);
      });

      it("is not included in undiscarded scope", async () => {
        expect(await Post.undiscarded()).toEqual([]);
      });

      it("is included in discarded scope", async () => {
        expect(await Post.discarded()).toEqual([post]);
      });

      it("should be discarded?", async () => {
        expect(post.isDiscarded()).toBe(true);
      });

      it("should not be undiscarded?", async () => {
        expect(post.isUndiscarded()).toBe(false);
      });

      it("should not be kept?", async () => {
        expect(post.isKept()).toBe(false);
      });

      describe("#discard", () => {
        it("doesn't change discarded_at", async () => {
          await expect(() => post.discard()).not.toChange(() => post.discarded_at);
        });

        it("doesn't change discarded_at in DB", async () => {
          await expect(() => post.discard()).not.toChange(
            async () => (await reloaded(post)).discarded_at,
          );
        });

        it("returns false", async () => {
          expect(await post.discard()).toBe(false);
        });
      });

      describe("#discard!", () => {
        it("raises Discard::RecordNotDiscarded", async () => {
          await expect(post.discardBang()).rejects.toThrow(
            new Discard.RecordNotDiscarded("A discarded record cannot be discarded", post),
          );
        });
      });

      describe("#undiscard", () => {
        it("clears discarded_at", async () => {
          await expect(() => post.undiscard()).toChange(() => post.discarded_at, { to: null });
        });

        it("clears discarded_at in DB", async () => {
          await expect(() => post.undiscard()).toChange(
            async () => (await reloaded(post)).discarded_at,
            { to: null },
          );
        });
      });

      describe("#undiscard!", () => {
        it("clears discarded_at", async () => {
          await expect(() => post.undiscardBang()).toChange(() => post.discarded_at, { to: null });
        });

        it("clears discarded_at in DB", async () => {
          await expect(() => post.undiscardBang()).toChange(
            async () => (await reloaded(post)).discarded_at,
            { to: null },
          );
        });
      });
    });
  });

  describe("with default scope", () => {
    class WithDefaultScope extends DiscardRecord {
      static {
        include(this, Discard.Model);
        this.defaultScope(function () {
          return (this as unknown as typeof WithDefaultScope).kept();
        });
      }
    }
    withModel(WithDefaultScope, (t) => {
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    const klass = WithDefaultScope;

    describe("an undiscarded record", () => {
      let record: WithDefaultScope;

      beforeEach(async () => {
        record = await klass.createBang();
      });

      it("is included in the default scope", async () => {
        expect(await klass.all()).toEqual([record]);
      });

      it("is included in kept scope", async () => {
        expect(await klass.kept()).toEqual([record]);
      });

      it("is included in undiscarded scope", async () => {
        expect(await klass.undiscarded()).toEqual([record]);
      });

      it("is included in with_discarded scope", async () => {
        expect(await klass.withDiscarded()).toEqual([record]);
      });

      it("is not included in discarded scope", async () => {
        expect(await klass.discarded()).toEqual([]);
      });
    });

    describe("a discarded record", () => {
      let record: WithDefaultScope;

      beforeEach(async () => {
        record = await klass.createBang({ discarded_at: Time.current() });
      });

      it("is not included in the default scope", async () => {
        expect(await klass.all()).toEqual([]);
      });

      it("is not included in kept scope", async () => {
        expect(await klass.kept()).toEqual([]);
      });

      it("is not included in undiscarded scope", async () => {
        expect(await klass.kept()).toEqual([]);
      });

      it("is not included in discarded scope", async () => {
        expect(await klass.discarded()).toEqual([]);
      });

      it("is included in with_discarded scope", async () => {
        expect(await klass.withDiscarded()).toEqual([record]);
      });

      it("is included in with_discarded.discarded scope", async () => {
        expect(await klass.withDiscarded().discarded()).toEqual([record]);
      });
    });
  });

  describe("with custom column name", () => {
    class Post extends DiscardRecord {
      declare title: string;
      declare deleted_at: Time | null;

      static {
        include(this, Discard.Model);
        this.discardColumn = "deleted_at";
      }
    }
    withModel(Post, (t) => {
      t.string("title");
      t.datetime("deleted_at");
      t.timestamps({ null: false });
    });

    describe("an undiscarded Post", () => {
      let post: Post;

      beforeEach(async () => {
        post = await Post.createBang({ title: "My very first post" });
      });

      it("is included in the default scope", async () => {
        expect(await Post.all()).toEqual([post]);
      });

      it("is included in kept scope", async () => {
        expect(await Post.kept()).toEqual([post]);
      });

      it("is included in undiscarded scope", async () => {
        expect(await Post.undiscarded()).toEqual([post]);
      });

      it("is not included in discarded scope", async () => {
        expect(await Post.discarded()).toEqual([]);
      });

      it("should not be discarded?", async () => {
        expect(post.isDiscarded()).toBe(false);
      });

      it("should be undiscarded?", async () => {
        expect(post.isUndiscarded()).toBe(true);
      });

      it("should be kept?", async () => {
        expect(post.isKept()).toBe(true);
      });

      describe("#discard", () => {
        it("sets discarded_at", async () => {
          await expect(() => post.discard()).toChange(() => post.deleted_at);
        });

        it("sets discarded_at in DB", async () => {
          await expect(() => post.discard()).toChange(
            async () => (await reloaded(post)).deleted_at,
          );
        });
      });

      describe("#undiscard", () => {
        it("doesn't change discarded_at", async () => {
          await expect(() => post.undiscard()).not.toChange(() => post.deleted_at);
        });

        it("doesn't change discarded_at in DB", async () => {
          await expect(() => post.undiscard()).not.toChange(
            async () => (await reloaded(post)).deleted_at,
          );
        });
      });
    });

    describe("discarded Post", () => {
      let post: Post;

      beforeEach(async () => {
        post = await Post.createBang({
          title: "A discarded post",
          deleted_at: Time.parse("2017-01-01"),
        });
      });

      it("is included in the default scope", async () => {
        expect(await Post.all()).toEqual([post]);
      });

      it("is not included in kept scope", async () => {
        expect(await Post.kept()).toEqual([]);
      });

      it("is not included in undiscarded scope", async () => {
        expect(await Post.undiscarded()).toEqual([]);
      });

      it("is included in discarded scope", async () => {
        expect(await Post.discarded()).toEqual([post]);
      });

      it("should be discarded?", async () => {
        expect(post.isDiscarded()).toBe(true);
      });

      it("should not be undiscarded?", async () => {
        expect(post.isUndiscarded()).toBe(false);
      });

      it("should not be kept?", async () => {
        expect(post.isKept()).toBe(false);
      });

      describe("#discard", () => {
        it("doesn't change discarded_at", async () => {
          await expect(() => post.discard()).not.toChange(() => post.deleted_at);
        });

        it("doesn't change discarded_at in DB", async () => {
          await expect(() => post.discard()).not.toChange(
            async () => (await reloaded(post)).deleted_at,
          );
        });
      });

      describe("#undiscard", () => {
        it("clears discarded_at", async () => {
          await expect(() => post.undiscard()).toChange(() => post.deleted_at, { to: null });
        });

        it("clears discarded_at in DB", async () => {
          await expect(() => post.undiscard()).toChange(
            async () => (await reloaded(post)).deleted_at,
            { to: null },
          );
        });
      });
    });
  });

  describe(".discard_all", () => {
    class Post extends DiscardRecord {
      declare title: string;

      static {
        include(this, Discard.Model);
      }
    }
    withModel(Post, (t) => {
      t.string("title");
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;
    let post2: Post;

    beforeEach(async () => {
      post = await Post.createBang({ title: "My very first post" });
      post2 = await Post.createBang({ title: "A second post" });
    });

    it("can discard all posts", async () => {
      await expect(() =>
        expect(() => Post.discardAll()).toChange(async () => (await reloaded(post)).isDiscarded(), {
          to: true,
        }),
      ).toChange(async () => (await reloaded(post2)).isDiscarded(), { to: true });
    });

    it("can discard a single post", async () => {
      await bulk(Post.where({ id: post.id })).discardAll();
      expect((await reloaded(post)).isDiscarded()).toBe(true);
      expect((await reloaded(post2)).isDiscarded()).toBe(false);
    });

    it("can discard no records", async () => {
      await bulk(Post.where({ id: [] })).discardAll();
      expect((await reloaded(post)).isDiscarded()).toBe(false);
      expect((await reloaded(post2)).isDiscarded()).toBe(false);
    });

    describe("through a collection", () => {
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
        declare comments: CollectionProxy<Comment> & BulkDiscard;

        static {
          include(this, Discard.Model);
          this.hasMany("comments");
        }
      }
      withModel(User, (t) => {
        t.datetime("discarded_at");
        t.timestamps({ null: false });
      });

      it("can be discard all related posts", async () => {
        const user1 = await User.createBang();
        const user2 = await User.createBang();

        for (let i = 0; i < 2; i++) await user1.comments.createBang();
        for (let i = 0; i < 2; i++) await user2.comments.createBang();

        await user1.comments.discardAll();
        await user1.comments.each((comment) => {
          expect(comment.isDiscarded()).toBe(true);
          expect(comment.isUndiscarded()).toBe(false);
          expect(comment.isKept()).toBe(false);
        });
        await user2.comments.each((comment) => {
          expect(comment.isDiscarded()).toBe(false);
          expect(comment.isUndiscarded()).toBe(true);
          expect(comment.isKept()).toBe(true);
        });
      });
    });
  });

  describe(".discard_all!", () => {
    class Post extends DiscardRecord {
      declare title: string;

      static {
        include(this, Discard.Model);
      }
    }
    withModel(Post, (t) => {
      t.string("title");
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;
    let post2: Post;

    beforeEach(async () => {
      post = await Post.createBang({ title: "My very first post" });
      post2 = await Post.createBang({ title: "A second post" });
    });

    it("can discard all posts", async () => {
      await expect(() =>
        expect(() => Post.discardAllBang()).toChange(
          async () => (await reloaded(post)).isDiscarded(),
          { to: true },
        ),
      ).toChange(async () => (await reloaded(post2)).isDiscarded(), { to: true });
    });
  });

  describe(".undiscard_all", () => {
    class Post extends DiscardRecord {
      declare title: string;

      static {
        include(this, Discard.Model);
      }
    }
    withModel(Post, (t) => {
      t.string("title");
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;
    let post2: Post;

    beforeEach(async () => {
      post = await Post.createBang({ title: "My very first post", discarded_at: Time.now() });
      post2 = await Post.createBang({ title: "A second post", discarded_at: Time.now() });
    });

    it("can undiscard all posts", async () => {
      await expect(() =>
        expect(() => Post.undiscardAll()).toChange(
          async () => (await reloaded(post)).isDiscarded(),
          { to: false },
        ),
      ).toChange(async () => (await reloaded(post2)).isDiscarded(), { to: false });
    });

    it("can undiscard a single post", async () => {
      await bulk(Post.where({ id: post.id })).undiscardAll();
      expect((await reloaded(post)).isDiscarded()).toBe(false);
      expect((await reloaded(post2)).isDiscarded()).toBe(true);
    });

    it("can undiscard no records", async () => {
      await bulk(Post.where({ id: [] })).undiscardAll();
      expect((await reloaded(post)).isDiscarded()).toBe(true);
      expect((await reloaded(post2)).isDiscarded()).toBe(true);
    });
  });

  describe(".undiscard_all!", () => {
    class Post extends DiscardRecord {
      declare title: string;

      static {
        include(this, Discard.Model);
      }
    }
    withModel(Post, (t) => {
      t.string("title");
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;
    let post2: Post;

    beforeEach(async () => {
      post = await Post.createBang({ title: "My very first post", discarded_at: Time.now() });
      post2 = await Post.createBang({ title: "A second post", discarded_at: Time.now() });
    });

    it("can undiscard all posts", async () => {
      await expect(() =>
        expect(() => Post.undiscardAllBang()).toChange(
          async () => (await reloaded(post)).isDiscarded(),
          { to: false },
        ),
      ).toChange(async () => (await reloaded(post2)).isDiscarded(), { to: false });
    });
  });

  describe("discard callbacks", () => {
    class Post extends DiscardRecord {
      static {
        include(this, Discard.Model);
        this.beforeDiscard(":doBeforeDiscard");
        this.beforeSave(":doBeforeSave");
        this.afterSave(":doAfterSave");
        this.afterDiscard(":doAfterDiscard");
      }

      doBeforeDiscard(): unknown {
        return null;
      }

      doBeforeSave(): void {}

      doAfterSave(): void {}

      doAfterDiscard(): void {}
    }
    withModel(Post, (t) => {
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;

    beforeEach(async () => {
      post = await Post.createBang();
    });

    it("runs callbacks in correct order", async () => {
      const beforeDiscard = vi.spyOn(post, "doBeforeDiscard");
      const beforeSave = vi.spyOn(post, "doBeforeSave");
      const afterSave = vi.spyOn(post, "doAfterSave");
      const afterDiscard = vi.spyOn(post, "doAfterDiscard");

      expect(await post.discard()).toBe(true);
      expect(post.isDiscarded()).toBe(true);

      expect(beforeDiscard).toHaveBeenCalledOnce();
      expect(beforeSave).toHaveBeenCalledOnce();
      expect(afterSave).toHaveBeenCalledOnce();
      expect(afterDiscard).toHaveBeenCalledOnce();
      expect(beforeDiscard).toHaveBeenCalledBefore(beforeSave);
      expect(beforeSave).toHaveBeenCalledBefore(afterSave);
      expect(afterSave).toHaveBeenCalledBefore(afterDiscard);
    });

    describe("before_discard", () => {
      it("can allow discard", async () => {
        const before = vi.spyOn(post, "doBeforeDiscard").mockReturnValue(true);
        expect(await post.discard()).toBe(true);
        expect(post.isDiscarded()).toBe(true);
        expect(before).toHaveBeenCalledOnce();
      });

      it("can prevent discard", async () => {
        const before = vi.spyOn(post, "doBeforeDiscard").mockImplementation(abortCallback);
        expect(await post.discard()).toBe(false);
        expect(post.isDiscarded()).toBe(false);
        expect(before).toHaveBeenCalledOnce();
      });

      describe("#discard!", () => {
        it("raises Discard::RecordNotDiscarded", async () => {
          const before = vi.spyOn(post, "doBeforeDiscard").mockImplementation(abortCallback);
          await expect(post.discardBang()).rejects.toThrow(
            new Discard.RecordNotDiscarded("Failed to discard the record", post),
          );
          expect(before).toHaveBeenCalledOnce();
        });
      });
    });
  });

  describe("undiscard callbacks", () => {
    class Post extends DiscardRecord {
      static {
        include(this, Discard.Model);
        this.beforeUndiscard(":doBeforeUndiscard");
        this.beforeSave(":doBeforeSave");
        this.afterSave(":doAfterSave");
        this.afterUndiscard(":doAfterUndiscard");
      }

      doBeforeUndiscard(): unknown {
        return null;
      }

      doBeforeSave(): void {}

      doAfterSave(): void {}

      doAfterUndiscard(): void {}
    }
    withModel(Post, (t) => {
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;

    beforeEach(async () => {
      post = await Post.createBang({ discarded_at: Time.now() });
    });

    it("runs callbacks in correct order", async () => {
      const beforeUndiscard = vi.spyOn(post, "doBeforeUndiscard");
      const beforeSave = vi.spyOn(post, "doBeforeSave");
      const afterSave = vi.spyOn(post, "doAfterSave");
      const afterUndiscard = vi.spyOn(post, "doAfterUndiscard");

      expect(await post.undiscard()).toBe(true);
      expect(post.isDiscarded()).toBe(false);

      expect(beforeUndiscard).toHaveBeenCalledOnce();
      expect(beforeSave).toHaveBeenCalledOnce();
      expect(afterSave).toHaveBeenCalledOnce();
      expect(afterUndiscard).toHaveBeenCalledOnce();
      expect(beforeUndiscard).toHaveBeenCalledBefore(beforeSave);
      expect(beforeSave).toHaveBeenCalledBefore(afterSave);
      expect(afterSave).toHaveBeenCalledBefore(afterUndiscard);
    });

    describe("before_undiscard", () => {
      it("can allow undiscard", async () => {
        const before = vi.spyOn(post, "doBeforeUndiscard").mockReturnValue(true);
        expect(await post.undiscard()).toBe(true);
        expect(post.isDiscarded()).toBe(false);
        expect(before).toHaveBeenCalledOnce();
      });

      it("can prevent undiscard", async () => {
        const before = vi.spyOn(post, "doBeforeUndiscard").mockImplementation(abortCallback);
        expect(await post.undiscard()).toBe(false);
        expect(post.isDiscarded()).toBe(true);
        expect(before).toHaveBeenCalledOnce();
      });

      describe("#undiscard!", () => {
        it("raises Discard::RecordNotUndiscarded", async () => {
          const before = vi.spyOn(post, "doBeforeUndiscard").mockImplementation(abortCallback);
          await expect(post.undiscardBang()).rejects.toThrow(
            new Discard.RecordNotUndiscarded("Failed to undiscard the record", post),
          );
          expect(before).toHaveBeenCalledOnce();
        });
      });
    });
  });

  describe("discarded? value within validations and callbacks", () => {
    class Post extends DiscardRecord {
      static {
        include(this, Discard.Model);
        this.validate(":guardedValidation", { if: ":isDiscarded" });
        this.beforeDiscard(":guardedBeforeDiscard", { if: ":isDiscarded" });
        this.afterDiscard(":guardedAfterDiscard", { if: ":isDiscarded" });
        this.beforeUndiscard(":guardedBeforeUndiscard", { if: ":isDiscarded" });
        this.afterUndiscard(":guardedAfterUndiscard", { if: ":isDiscarded" });
      }

      guardedValidation(): void {}

      guardedBeforeDiscard(): void {}

      guardedAfterDiscard(): void {}

      guardedBeforeUndiscard(): void {}

      guardedAfterUndiscard(): void {}
    }
    withModel(Post, (t) => {
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    describe("on #discard", () => {
      let post: Post;

      beforeEach(async () => {
        post = await Post.createBang();
      });

      it("skips validations gated on if: :discarded?", async () => {
        const guarded = vi.spyOn(post, "guardedValidation");
        expect(await post.discard()).toBe(true);
        expect(guarded).not.toHaveBeenCalled();
      });

      it("does not run before_discard gated on if: :discarded?", async () => {
        const guarded = vi.spyOn(post, "guardedBeforeDiscard");
        expect(await post.discard()).toBe(true);
        expect(guarded).not.toHaveBeenCalled();
      });

      it("runs after_discard gated on if: :discarded?", async () => {
        const guarded = vi.spyOn(post, "guardedAfterDiscard");
        expect(await post.discard()).toBe(true);
        expect(guarded).toHaveBeenCalledOnce();
      });
    });

    describe("on #undiscard", () => {
      let post: Post;

      beforeEach(async () => {
        post = await Post.createBang({ discarded_at: Time.now() });
      });

      it("runs before_undiscard gated on if: :discarded?", async () => {
        const guarded = vi.spyOn(post, "guardedBeforeUndiscard");
        expect(await post.undiscard()).toBe(true);
        expect(guarded).toHaveBeenCalledOnce();
      });

      it("does not run after_undiscard gated on if: :discarded?", async () => {
        const guarded = vi.spyOn(post, "guardedAfterUndiscard");
        expect(await post.undiscard()).toBe(true);
        expect(guarded).not.toHaveBeenCalled();
      });
    });
  });

  describe("when a callback raises during discard", () => {
    class Post extends DiscardRecord {
      static {
        include(this, Discard.Model);
        this.afterDiscard(":boom");
      }

      boom(): void {
        throw new RuntimeError("boom");
      }
    }
    withModel(Post, (t) => {
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;

    beforeEach(async () => {
      post = await Post.createBang();
    });

    it("propagates the exception", async () => {
      await expect(post.discard()).rejects.toThrow("boom");
    });

    it("rolls back the DB write", async () => {
      await expect(() => post.discard().catch(() => null)).not.toChange(async () =>
        (await Post.find(post.id)).isDiscarded(),
      );
    });

    it("clears dirty tracking on the rolled-back attribute", async () => {
      await post.discard().catch(() => null);
      expect(post.discarded_atChanged()).toBe(false);
    });

    describe("#discard!", () => {
      it("propagates the callback exception", async () => {
        await expect(post.discardBang()).rejects.toThrow("boom");
      });
    });
  });

  describe("when a callback raises during undiscard", () => {
    class Post extends DiscardRecord {
      static {
        include(this, Discard.Model);
        this.afterUndiscard(":boom");
      }

      boom(): void {
        throw new RuntimeError("boom");
      }
    }
    withModel(Post, (t) => {
      t.datetime("discarded_at");
      t.timestamps({ null: false });
    });

    let post: Post;

    beforeEach(async () => {
      post = await Post.createBang({ discarded_at: Time.current() });
    });

    it("propagates the exception", async () => {
      await expect(post.undiscard()).rejects.toThrow("boom");
    });

    it("rolls back the DB write", async () => {
      await expect(() => post.undiscard().catch(() => null)).not.toChange(async () =>
        (await Post.find(post.id)).isDiscarded(),
      );
    });

    it("clears dirty tracking on the rolled-back attribute", async () => {
      await post.undiscard().catch(() => null);
      expect(post.discarded_atChanged()).toBe(false);
    });
  });
});
