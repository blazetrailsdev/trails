import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";

import { SessionHijacking } from "../lib/index.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::SessionHijacking", () => {
  const describedClass = SessionHijacking;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  it("accepts a session without changes to tracked parameters", async () => {
    const session = { foo: "bar" };
    await h.get("/", {}, { "rack.session": session });
    await h.get("/", {}, { "rack.session": session });
    expect(session.foo).toBe("bar");
  });

  it("denies requests with a changing User-Agent header", async () => {
    const session = { foo: "bar" };
    await h.get("/", {}, { "rack.session": session, HTTP_USER_AGENT: "a" });
    await h.get("/", {}, { "rack.session": session, HTTP_USER_AGENT: "b" });
    expect(session).toBeEmpty();
  });

  it("accepts requests with a changing Accept-Encoding header", async () => {
    const session = { foo: "bar" };
    await h.get("/", {}, { "rack.session": session, HTTP_ACCEPT_ENCODING: "a" });
    await h.get("/", {}, { "rack.session": session, HTTP_ACCEPT_ENCODING: "b" });
    expect(session).not.toBeEmpty();
  });

  it("accepts requests with a changing Version header", async () => {
    const session = { foo: "bar" };
    await h.get("/", {}, { "rack.session": session, SERVER_PROTOCOL: "HTTP/1.0" });
    await h.get("/", {}, { "rack.session": session, SERVER_PROTOCOL: "HTTP/1.1" });
    expect(session.foo).toBe("bar");
  });
});
