import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import type { Base as ActiveRecordBase } from "@blazetrails/activerecord";
import { Base } from "../../lib/index.js";
import type { ActiveRecord } from "../../lib/adapters/active-record.js";

type Model = typeof ActiveRecordBase & { toAdapter(): ActiveRecord };
type Attrs = Record<string, unknown>;

export function exampleAppWithOrmAdapter(userClass: () => Model, noteClass: () => Model): void {
  const createModel = (klass: Model, attrs: Attrs = {}) => klass.createBang(attrs);
  const reloadModel = (model: ActiveRecordBase) =>
    (model.constructor as Model).find(model.id) as Promise<ActiveRecordBase & Attrs>;

  describe("an ORM class", () => {
    const subject = () => noteClass();

    it("#to_adapter should return an adapter instance", () => {
      expect(subject().toAdapter()).toBeInstanceOf(Base);
    });

    it("#to_adapter should return an adapter for the receiver", () => {
      expect(subject().toAdapter().klass).toBe(subject());
    });

    it("#to_adapter should be cached", () => {
      expect(subject().toAdapter()).toBe(subject().toAdapter());
    });
  });

  describe("adapter instance", () => {
    const noteAdapter = () => noteClass().toAdapter();
    const userAdapter = () => userClass().toAdapter();

    describe("#get!(id)", () => {
      it("should return the instance with id if it exists", async () => {
        const user = await createModel(userClass());
        expect(await userAdapter().getBang(user.id)).toEqualRuby(user);
      });

      it("should allow to_key like arguments", async () => {
        const user = await createModel(userClass());
        expect(await userAdapter().getBang(user.toKey())).toEqualRuby(user);
      });

      it("should raise an error if there is no instance with that id", async () => {
        await expect(userAdapter().getBang("nonexistent id")).rejects.toThrow();
      });
    });

    describe("#get(id)", () => {
      it("should return the instance with id if it exists", async () => {
        const user = await createModel(userClass());
        expect(await userAdapter().get(user.id)).toEqualRuby(user);
      });

      it("should allow to_key like arguments", async () => {
        const user = await createModel(userClass());
        expect(await userAdapter().get(user.toKey())).toEqualRuby(user);
      });

      it("should return nil if there is no instance with that id", async () => {
        expect(await userAdapter().get("nonexistent id")).toBeNull();
      });
    });

    describe("#find_first", () => {
      describe("(conditions)", () => {
        it("should return first model matching conditions, if it exists", async () => {
          const user = await createModel(userClass(), { name: "Fred" });
          expect(await userAdapter().findFirst({ name: "Fred" })).toEqualRuby(user);
        });

        it("should return nil if no conditions match", async () => {
          expect(await userAdapter().findFirst({ name: "Betty" })).toEqualRuby(null);
        });

        it("should return the first model if no conditions passed", async () => {
          const user = await createModel(userClass());
          await createModel(userClass());
          expect(await userAdapter().findFirst()).toEqualRuby(user);
        });

        it("when conditions contain associated object, should return first model if it exists", async () => {
          const user = await createModel(userClass());
          const note = await createModel(noteClass(), { owner: user });
          expect(await noteAdapter().findFirst({ owner: user })).toEqualRuby(note);
        });

        it("understands :id as a primary key condition (allowing scoped finding)", async () => {
          await createModel(userClass(), { name: "Fred" });
          const user = await createModel(userClass(), { name: "Fred" });
          expect(await userAdapter().findFirst({ id: user.id, name: "Fred" })).toEqualRuby(user);
          expect(await userAdapter().findFirst({ id: user.id, name: "Not Fred" })).toBeNull();
        });
      });

      describe("(:order => <order array>)", () => {
        it("should return first model in specified order", async () => {
          await createModel(userClass(), { name: "Fred", rating: 1 });
          const user2 = await createModel(userClass(), { name: "Fred", rating: 2 });
          expect(
            await userAdapter().findFirst({ order: ["name", ["rating", "desc"]] }),
          ).toEqualRuby(user2);
        });
      });

      describe("(:conditions => <conditions hash>, :order => <order array>)", () => {
        it("should return first model matching conditions, in specified order", async () => {
          await createModel(userClass(), { name: "Fred", rating: 1 });
          const user2 = await createModel(userClass(), { name: "Fred", rating: 2 });
          expect(
            await userAdapter().findFirst({
              conditions: { name: "Fred" },
              order: ["rating", "desc"],
            }),
          ).toEqualRuby(user2);
        });
      });
    });

    describe("#find_all", () => {
      describe("(conditions)", () => {
        it("should return only models matching conditions", async () => {
          const user1 = await createModel(userClass(), { name: "Fred" });
          const user2 = await createModel(userClass(), { name: "Fred" });
          await createModel(userClass(), { name: "Betty" });
          expect(await userAdapter().findAll({ name: "Fred" }).toArray()).toEqualRuby([
            user1,
            user2,
          ]);
        });

        it("should return all models if no conditions passed", async () => {
          const user1 = await createModel(userClass(), { name: "Fred" });
          const user2 = await createModel(userClass(), { name: "Fred" });
          const user3 = await createModel(userClass(), { name: "Betty" });
          expect(await userAdapter().findAll().toArray()).toEqualRuby([user1, user2, user3]);
        });

        it("should return empty array if no conditions match", async () => {
          expect(await userAdapter().findAll({ name: "Fred" }).toArray()).toEqualRuby([]);
        });

        it("when conditions contain associated object, should return first model if it exists", async () => {
          const [user1, user2] = [await createModel(userClass()), await createModel(userClass())];
          await createModel(noteClass(), { owner: user1 });
          const note2 = await createModel(noteClass(), { owner: user2 });
          expect(await noteAdapter().findAll({ owner: user2 }).toArray()).toEqualRuby([note2]);
        });
      });

      describe("(:order => <order array>)", () => {
        it("should return all models in specified order", async () => {
          const user1 = await createModel(userClass(), { name: "Fred", rating: 1 });
          const user2 = await createModel(userClass(), { name: "Fred", rating: 2 });
          const user3 = await createModel(userClass(), { name: "Betty", rating: 1 });
          expect(
            await userAdapter()
              .findAll({ order: ["name", ["rating", "desc"]] })
              .toArray(),
          ).toEqualRuby([user3, user2, user1]);
        });
      });

      describe("(:conditions => <conditions hash>, :order => <order array>)", () => {
        it("should return only models matching conditions, in specified order", async () => {
          const user1 = await createModel(userClass(), { name: "Fred", rating: 1 });
          const user2 = await createModel(userClass(), { name: "Fred", rating: 2 });
          await createModel(userClass(), { name: "Betty", rating: 1 });
          expect(
            await userAdapter()
              .findAll({ conditions: { name: "Fred" }, order: ["rating", "desc"] })
              .toArray(),
          ).toEqualRuby([user2, user1]);
        });
      });

      describe("(:limit => <number of items>)", () => {
        it("should return a limited set of matching models", async () => {
          const user1 = await createModel(userClass(), { name: "Fred", rating: 1 });
          const user2 = await createModel(userClass(), { name: "Fred", rating: 2 });
          await createModel(userClass(), { name: "Betty", rating: 1 });
          expect(await userAdapter().findAll({ limit: 1 }).toArray()).toEqualRuby([user1]);
          expect(await userAdapter().findAll({ limit: 2 }).toArray()).toEqualRuby([user1, user2]);
        });
      });

      describe("(:offset => <offset number>) with limit (as DataMapper doesn't allow offset on its own)", () => {
        it("should return an offset set of matching models", async () => {
          const user1 = await createModel(userClass(), { name: "Fred", rating: 1 });
          const user2 = await createModel(userClass(), { name: "Fred", rating: 2 });
          const user3 = await createModel(userClass(), { name: "Betty", rating: 1 });
          expect(await userAdapter().findAll({ limit: 3, offset: 0 }).toArray()).toEqualRuby([
            user1,
            user2,
            user3,
          ]);
          expect(await userAdapter().findAll({ limit: 3, offset: 1 }).toArray()).toEqualRuby([
            user2,
            user3,
          ]);
          expect(await userAdapter().findAll({ limit: 1, offset: 1 }).toArray()).toEqualRuby([
            user2,
          ]);
        });
      });
    });

    describe("#create!(attributes)", () => {
      it("should create a model with the passed attributes", async () => {
        const user = await userAdapter().createBang({ name: "Fred" });
        expect((await reloadModel(user)).name).toBe("Fred");
      });

      it("should raise error when create fails", async () => {
        const note = await createModel(noteClass());
        await expect(userAdapter().createBang({ user: note })).rejects.toThrow();
      });

      it("when attributes contain an associated object, should create a model with the attributes", async () => {
        const user = await createModel(userClass());
        const note = await noteAdapter().createBang({ owner: user });
        expect(await (await reloadModel(note)).owner).toEqualRuby(user);
      });

      it("when attributes contain an has_many assoc, should create a model with the attributes", async () => {
        const notes = [await createModel(noteClass()), await createModel(noteClass())];
        const user = await userAdapter().createBang({ notes });
        const reloaded = (await reloadModel(user)).notes as { toArray(): Promise<unknown[]> };
        expect(await reloaded.toArray()).toEqualRuby(notes);
      });
    });

    describe("#destroy(instance)", () => {
      it("should destroy the instance if it exists", async () => {
        const user = await createModel(userClass());
        expect(await userAdapter().destroy(user)).toBeTruthy();
        expect(await userAdapter().get(user.id)).toBeNull();
      });

      it("should return nil if passed with an invalid instance", async () => {
        expect(await userAdapter().destroy("nonexistent instance")).toBeNull();
      });

      it("should not destroy the instance if it doesn't match the model class", async () => {
        const user = await createModel(userClass());
        expect(await noteAdapter().destroy(user)).toBeNull();
        expect(await userAdapter().get(user.id)).toEqualRuby(user);
      });
    });
  });
}
