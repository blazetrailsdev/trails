import "./helper.js";
import { rbEql, rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { describe, expect, it } from "vitest";
import { GID } from "../lib/uri/gid.js";

describe("URI::GID class wrapper", () => {
  it("GID.parse exposes app / modelName / modelId / params", () => {
    const gid = GID.parse("gid://bcx/Person/5?hello=world");
    expect(gid.app).toBe("bcx");
    expect(gid.modelName).toBe("Person");
    expect(gid.modelId).toBe("5");
    expect(gid.params!.get("hello")).toBe("world");
    expect(gid.toString()).toBe("gid://bcx/Person/5?hello=world");
  });

  it("GID.create builds from app + model instance", () => {
    const gid = GID.create(
      "bcx",
      new (class Person {
        id = 5;
      })(),
    );
    expect(gid.toString()).toBe("gid://bcx/Person/5");
  });

  it("GID.build accepts a components-hash with composite primary key", () => {
    const gid = GID.build({
      app: "bcx",
      modelName: "CompositePrimaryKeyModel",
      modelId: ["tenant", "id"],
      params: { db: "primary" },
    });
    expect(gid.toString()).toBe("gid://bcx/CompositePrimaryKeyModel/tenant/id?db=primary");
    expect(gid.modelId).toEqual(["tenant", "id"]);
  });

  it("GID.validateApp rejects invalid app names", () => {
    expect(() => GID.validateApp(null)).toThrow();
    expect(() => GID.validateApp("foo_bar")).toThrow();
    expect(GID.validateApp("foo-bar")).toBe("foo-bar");
  });

  it("GID#deconstructKeys answers the live components", () => {
    const gid = GID.parse("gid://bcx/Person/5?k=v");
    const a = gid.deconstructKeys(null);
    expect([a.app, a.modelName, a.modelId, a.params]).toEqual(["bcx", "Person", "5", gid.params]);
  });

  it("is eql? and hashes alike by its components, without normalizing the app", () => {
    const gid = GID.parse("gid://bcx/Person/5?k=v");
    const same = GID.parse("gid://bcx/Person/5?k=v");
    const upper = GID.parse("gid://BCX/Person/5?k=v");
    expect(rbEql(gid, same)).toBe(true);
    expect(rbHash(gid)).toBe(rbHash(same));
    expect(rbEqual(gid, upper)).toBe(true);
    expect(rbEql(gid, upper)).toBe(false);
    expect(rbHash(gid)).not.toBe(rbHash(upper));
  });
});
