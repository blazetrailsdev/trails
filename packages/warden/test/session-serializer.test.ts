import type {} from "@blazetrails/vitest-matchers";
import { MockRequest } from "@blazetrails/rack";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionSerializer } from "../lib/session-serializer.js";

describe("Warden::SessionSerializer", () => {
  let env: Record<string, unknown>;
  let session: SessionSerializer;

  beforeEach(() => {
    env = MockRequest.envFor("/?", { HTTP_VERSION: "1.1", REQUEST_METHOD: "GET" });
    env["rack.session"] ??= {};
    session = new SessionSerializer(env);
  });

  it("should store data for the default scope", () => {
    session.store("user", "default");
    expect(env["rack.session"]).toEqual({ "warden.user.default.key": "user" });
  });

  it("should check if a data is stored or not", () => {
    expect(session.isStored("default")).toBeFalsy();
    session.store("user", "default");
    expect(session.isStored("default")).toBeTruthy();
  });

  it("should load an user from store", () => {
    expect(session.fetch("default")).toBeNull();
    session.store("user", "default");
    expect(session.fetch("default")).toBe("user");
  });

  it("should store data based on the scope", () => {
    session.store("user", "default");
    expect(session.fetch("default")).toBe("user");
    expect(session.fetch("another")).toBeNull();
  });

  it("should delete data from store", () => {
    session.store("user", "default");
    expect(session.fetch("default")).toBe("user");
    session.delete("default");
    expect(session.fetch("default")).toBeNull();
  });

  it("should delete information from store if user cannot be retrieved", () => {
    session.store("user", "default");
    expect(env["rack.session"]).toHaveKey("warden.user.default.key");
    vi.spyOn(session, "deserialize").mockReturnValue(null);
    session.fetch("default");
    expect(env["rack.session"]).not.toHaveKey("warden.user.default.key");
  });

  it("should support a nil session store", () => {
    env["rack.session"] = null;
    expect(session.fetch("default")).toBeNull();
  });
});
