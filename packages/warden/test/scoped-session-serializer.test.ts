import { Builder, MockRequest } from "@blazetrails/rack";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Warden } from "../lib/index.js";
import { SessionSerializer } from "../lib/session-serializer.js";

describe("Warden::Manager", () => {
  let env: Record<string, unknown>;

  beforeEach(() => {
    env = MockRequest.envFor("/?", { HTTP_VERSION: "1.1", REQUEST_METHOD: "GET" });
    env["rack.session"] ??= {};
    Warden.Manager!.serializeFromSession((k: unknown) => k);
    Warden.Manager!.serializeIntoSession((u: unknown) => u);
    delete (SessionSerializer.prototype as unknown as Record<string, unknown>).admin_serialize;
    delete (SessionSerializer.prototype as unknown as Record<string, unknown>).admin_deserialize;
  });

  afterEach(() => {
    Warden.Manager!.serializeFromSession((k: unknown) => k);
    Warden.Manager!.serializeIntoSession((u: unknown) => u);
    delete (SessionSerializer.prototype as unknown as Record<string, unknown>).admin_deserialize;
    delete (SessionSerializer.prototype as unknown as Record<string, unknown>).admin_serialize;
  });

  function isSerializerRespondTo(name: string): boolean {
    return rbObjRespondTo(new SessionSerializer(env), name);
  }

  function initializeWithScope(scope: string | null, block: (user: unknown) => unknown): void {
    new Builder(null, {}, () => {
      Warden.Manager!.serializeIntoSession(scope, block);
    });
  }

  it("should respond to :serialize", () => {
    expect(isSerializerRespondTo("serialize")).toBe(true);
  });

  it("should respond to :deserialize", () => {
    expect(isSerializerRespondTo("deserialize")).toBe(true);
  });

  it("should respond to {scope}_deserialize if Manager.serialize_from_session is called with scope", () => {
    new Builder(null, {}, () => {
      Warden.Manager!.serializeFromSession("admin", (n: unknown) => n);
    });
    expect(isSerializerRespondTo("admin_deserialize")).toBe(true);
  });

  it("should respond to {scope}_serialize if Manager.serialize_into_session is called with scope", () => {
    new Builder(null, {}, () => {
      Warden.Manager!.serializeIntoSession("admin", (n: unknown) => n);
    });
    expect(isSerializerRespondTo("admin_serialize")).toBe(true);
  });

  it("should execute serialize if no {scope}_serialize is present", async () => {
    let serializedObject: unknown = null;
    initializeWithScope(null, (user) => {
      serializedObject = user;
      return user;
    });
    const serializer = new SessionSerializer(env);
    await serializer.store("user", "admin");
    expect(serializedObject).toEqual("user");
  });

  it("should not have a {scope}_serialize by default", () => {
    expect(isSerializerRespondTo("admin_serialize")).toBe(false);
  });

  it("should execute {scope}_serialize when calling store with a scope", async () => {
    let serializedObject: unknown = null;
    initializeWithScope("admin", (user) => {
      serializedObject = user;
      return user;
    });

    const serializer = new SessionSerializer(env);
    await serializer.store("user", "admin");
    expect(serializedObject).toEqual("user");
  });

  it("should execute {scope}_deserialize when calling store with a scope", async () => {
    let serializedObject: unknown = null;

    new Builder(null, {}, () => {
      Warden.Manager!.serializeFromSession("admin", (key: unknown) => {
        serializedObject = key;
        return key;
      });
    });

    const serializer = new SessionSerializer(env);
    (env["rack.session"] as Record<string, unknown>)[serializer.keyFor("admin")] = "test";
    await serializer.fetch("admin");

    expect(serializedObject).toEqual("test");
  });

  it("should execute deserialize if {scope}_deserialize is not present", async () => {
    let serializedObject: unknown = null;

    new Builder(null, {}, () => {
      Warden.Manager!.serializeFromSession((key: unknown) => {
        serializedObject = key;
        return key;
      });
    });

    const serializer = new SessionSerializer(env);
    (env["rack.session"] as Record<string, unknown>)[serializer.keyFor("admin")] = "test";
    await serializer.fetch("admin");

    expect(serializedObject).toEqual("test");
  });
});
