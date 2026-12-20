import { describe, expect, it } from "vitest";
import { PhonySession } from "../../lib/test/phony-session.js";

type Env = Record<string, unknown>;

describe("OmniAuth::Test::PhonySession", () => {
  const response = [200, {}, ["OK"]];
  function setup() {
    const seen: Env[] = [];
    const inner = (env: Env) => {
      seen.push(env);
      return response;
    };
    return { seen, phony: new PhonySession(inner) };
  }

  describe("#call", () => {
    it("calls the app with the env and returns its response", () => {
      const { seen, phony } = setup();
      const env = {};
      expect(phony.call(env)).toBe(response);
      expect(seen.length).toBe(1);
      expect(seen[0]).toBe(env);
    });

    it("adds an empty session when the env has none", () => {
      const env = {};
      setup().phony.call(env);
      expect(env).toEqual({ "rack.session": {} });
    });

    it("adds an empty session when the env session is nil", () => {
      const env = { "rack.session": null };
      setup().phony.call(env);
      expect(env).toEqual({ "rack.session": {} });
    });

    it("uses the session already in the env", () => {
      const session = { user: "one" };
      const env = { "rack.session": session };
      setup().phony.call(env);
      expect(env["rack.session"]).toBe(session);
    });

    it("keeps the same session across requests", () => {
      const { phony } = setup();
      const first: Env = {};
      phony.call(first);
      (first["rack.session"] as Env)["user"] = "one";
      const second: Env = { "rack.session": { user: "two" } };
      phony.call(second);
      expect(second["rack.session"]).toBe(first["rack.session"]);
      expect(second).toEqual({ "rack.session": { user: "one" } });
    });
  });
});
