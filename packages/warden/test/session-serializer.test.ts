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

  it("should store data for the default scope", async () => {
    await session.store("user", "default");
    expect(env["rack.session"]).toEqual({ "warden.user.default.key": "user" });
  });

  it("should check if a data is stored or not", async () => {
    expect(await session.isStored("default")).toBeFalsy();
    await session.store("user", "default");
    expect(await session.isStored("default")).toBeTruthy();
  });

  it("should load an user from store", async () => {
    expect(await session.fetch("default")).toBeNull();
    await session.store("user", "default");
    expect(await session.fetch("default")).toBe("user");
  });

  it("should store data based on the scope", async () => {
    await session.store("user", "default");
    expect(await session.fetch("default")).toBe("user");
    expect(await session.fetch("another")).toBeNull();
  });

  it("should delete data from store", async () => {
    await session.store("user", "default");
    expect(await session.fetch("default")).toBe("user");
    await session.delete("default");
    expect(await session.fetch("default")).toBeNull();
  });

  it("should delete information from store if user cannot be retrieved", async () => {
    await session.store("user", "default");
    expect(env["rack.session"]).toHaveKey("warden.user.default.key");
    vi.spyOn(session, "deserialize").mockReturnValue(null);
    await session.fetch("default");
    expect(env["rack.session"]).not.toHaveKey("warden.user.default.key");
  });

  it("should support a nil session store", async () => {
    env["rack.session"] = null;
    expect(await session.fetch("default")).toBeNull();
  });
});
