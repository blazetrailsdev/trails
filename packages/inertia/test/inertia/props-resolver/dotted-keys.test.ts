import type { Json } from "../../test-helper.js";
import { describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { InertiaRails, PropEvaluator, PropsResolver } from "../../../lib/index.js";

describe("InertiaRails::PropsResolver::DottedKeys", () => {
  function expand(props: Record<string, unknown>): Json {
    return new PropsResolver.DottedKeys(props).expand() as unknown as Json;
  }

  async function evaluate(value: unknown, controller: object = {}) {
    return await new PropEvaluator(controller as never).call(value);
  }

  describe("props without dotted keys", () => {
    it("turns top-level keys into Symbols and leaves nested keys as they are", () => {
      expect(expand({ user: { name: "Jonathan" }, id: 1 })).toEqual({
        user: { name: "Jonathan" },
        id: 1,
      });
    });

    // PERMANENT-SKIP: `{ auth:, "auth" => }` holds one key twice, as a Symbol and as a String; a JS object has one key type.
    it.skip("keeps the later of a key given as a Symbol and as a String", () => {
      expect(expand({ ...{ auth: { id: 1 } }, auth: { role: "admin" } })).toEqual({
        auth: { role: "admin" },
      });
    });
  });

  describe("a dotted key", () => {
    it("becomes nested hashes", () => {
      expect(expand({ "auth.user.name": "Jonathan" })).toEqual({
        auth: { user: { name: "Jonathan" } },
      });
    });

    it("is written next to the dotted keys that start the same way", () => {
      const props = { "auth.user.name": "Jonathan", "auth.user.id": 1, "auth.role": "admin" };
      expect(expand(props)).toEqual({ auth: { user: { name: "Jonathan", id: 1 }, role: "admin" } });
    });

    it("is written into copies of the hashes it extends", () => {
      const user = Object.freeze({ id: 1 });
      const auth = Object.freeze({ user: user });
      expect(expand({ auth: auth, "auth.user.name": "Jonathan" })).toEqual({
        auth: { user: { id: 1, name: "Jonathan" } },
      });
      expect(auth).toEqual({ user: { id: 1 } });
    });

    it("replaces what the hash it extends holds at the same key", () => {
      expect(expand({ auth: { name: "old" }, "auth.name": "new" })).toEqual({
        auth: { name: "new" },
      });
    });

    it("replaces a key the hash holds as a String", () => {
      expect(expand({ auth: { name: "old" }, "auth.name": "new" })).toEqual({
        auth: { name: "new" },
      });
    });

    it("replaces what an earlier, longer dotted key set under it", () => {
      expect(expand({ "a.b.c": 1, "a.b": { d: 2 } })).toEqual({ a: { b: { d: 2 } } });
    });

    it("is set in the hash an earlier, shorter dotted key set", () => {
      expect(expand({ "a.b": { d: 2 }, "a.b.c": 1 })).toEqual({ a: { b: { d: 2, c: 1 } } });
    });
  });

  describe("a dotted key given after a value that is not a hash", () => {
    it("replaces it", () => {
      expect(expand({ auth: "guest", "auth.name": "Jonathan" })).toEqual({
        auth: { name: "Jonathan" },
      });
      expect(expand({ auth: null, "auth.name": "Jonathan" })).toEqual({
        auth: { name: "Jonathan" },
      });
      expect(expand({ auth: { user: 1 }, "auth.user.name": "Jonathan" })).toEqual({
        auth: { user: { name: "Jonathan" } },
      });
    });

    it("replaces a prop type", () => {
      const props = { auth: InertiaRails.optional(() => 1), "auth.name": "Jonathan" };
      expect(expand(props)).toEqual({ auth: { name: "Jonathan" } });
    });
  });

  describe("a dotted key given before the key it extends", () => {
    it("adds what that key does not set, after the keys it does set", () => {
      const auth = expand({ "auth.name": "Jonathan", auth: { id: 1 } }).auth;
      expect(auth).toEqual({ id: 1, name: "Jonathan" });
      expect(Object.keys(auth)).toEqual(["id", "name"]);
    });

    it("adds a hash that key does not hold", () => {
      const props = { "auth.user.name": "Jonathan", auth: { id: 1 } };
      expect(expand(props)).toEqual({ auth: { id: 1, user: { name: "Jonathan" } } });
    });

    it("does not overwrite what that key sets itself", () => {
      expect(expand({ "auth.name": "shared", auth: { name: "page" } })).toEqual({
        auth: { name: "page" },
      });
      expect(expand({ "auth.name": "shared", auth: { name: null } })).toEqual({
        auth: { name: null },
      });
    });

    it("does not replace a value that is not a hash", () => {
      expect(expand({ "auth.name": "Jonathan", auth: "guest" })).toEqual({ auth: "guest" });
      expect(expand({ "auth.name": "Jonathan", auth: null })).toEqual({ auth: null });
      expect(expand({ "auth.user.name": "Jonathan", auth: { user: null } })).toEqual({
        auth: { user: null },
      });
    });

    // PERMANENT-SKIP: `{ auth:, "auth.name" =>, "auth" => }` holds one key twice, as a Symbol and as a String; a JS object has one key type.
    it.skip("counts the last time the key it extends is given", () => {
      const props = {
        ...{ auth: { name: "first" }, "auth.name": "dotted" },
        auth: { name: "last" },
      };
      expect(expand(props)).toEqual({ auth: { name: "last" } });
    });
  });

  describe("a dotted key that extends a closure", () => {
    it("does not call the closure", () => {
      let called = false;
      expand({
        auth: () => {
          called = true;
        },
        "auth.name": "Jonathan",
      });
      expect(called).toBe(false);
    });

    it("is written into a copy of what the closure returns, once that is asked for", async () => {
      const returned = Object.freeze({ id: 1 });
      const props = expand({ auth: () => returned, "auth.name": "Jonathan" });
      expect(await evaluate(props.auth)).toEqual({ id: 1, name: "Jonathan" });
    });

    it("runs the closure as the controller", async () => {
      const controller = { currentUser: "Jonathan" };
      const props = expand({
        auth(this: typeof controller) {
          return { user: this.currentUser };
        },
        "auth.role": "admin",
      });
      expect(await evaluate(props.auth, controller)).toEqual({ user: "Jonathan", role: "admin" });
    });

    it("calls the closure once for several dotted keys", async () => {
      let calls = 0;
      const props = expand({
        auth: () => ({ id: (calls += 1) }),
        "auth.name": "Jonathan",
        "auth.role": "admin",
      });
      expect(await evaluate(props.auth)).toEqual({ id: 1, name: "Jonathan", role: "admin" });
      expect(calls).toBe(1);
    });

    it("is written into what a closure returned by the closure returns", async () => {
      const props = expand({ auth: () => () => ({ id: 1 }), "auth.name": "Jonathan" });
      expect(await evaluate(await evaluate(props.auth))).toEqual({ id: 1, name: "Jonathan" });
    });

    it("reaches a closure that a hash holds", async () => {
      const props = expand({ auth: { user: () => ({ id: 1 }) }, "auth.user.name": "Jonathan" });
      expect(await evaluate(props.auth.user)).toEqual({ id: 1, name: "Jonathan" });
    });

    it("replaces what the closure returns when that is not a hash", async () => {
      const props = expand({ auth: () => "guest", "auth.name": "Jonathan" });
      expect(await evaluate(props.auth)).toEqual({ name: "Jonathan" });
    });

    it("does not overwrite what the closure returns when it was given before the closure", async () => {
      const props = expand({
        "auth.name": "shared",
        "auth.role": "admin",
        auth: () => ({ name: "page" }),
      });
      expect(await evaluate(props.auth)).toEqual({ name: "page", role: "admin" });
      expect(await evaluate(expand({ "auth.name": "shared", auth: () => "guest" }).auth)).toBe(
        "guest",
      );
    });
  });

  describe("a dotted key that extends an object with `to_inertia`", () => {
    it("does not ask the object for its props", () => {
      const serializer = {
        calls: null as number | null,
        toInertia() {
          this.calls = (this.calls ?? 0) + 1;
          return { id: 1 };
        },
      };
      expand({ auth: serializer, "auth.name": "Jonathan" });
      expect(serializer.calls).toBeNull();
    });

    it("is written into what the object returns, once that is asked for", async () => {
      const serializer = {
        calls: null as number | null,
        toInertia() {
          this.calls = (this.calls ?? 0) + 1;
          return { id: 1 };
        },
      };
      const props = expand({ auth: serializer, "auth.name": "Jonathan" });
      expect(await evaluate(props.auth)).toEqual({ id: 1, name: "Jonathan" });
    });

    it("treats a hash with `to_inertia` as such an object", async () => {
      const hash = Object.assign(new Hash(), { toInertia: () => ({ id: 1 }) });
      const props = expand({ auth: hash, "auth.name": "Jonathan" });
      expect(await evaluate(props.auth)).toEqual({ id: 1, name: "Jonathan" });
    });
  });
});
