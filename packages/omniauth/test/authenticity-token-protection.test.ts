import type {} from "@blazetrails/vitest-matchers";
import { MockRequest, type RackEnv } from "@blazetrails/rack";
import { AuthenticityToken } from "@blazetrails/rack-protection";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthenticityError,
  AuthenticityTokenProtection,
} from "../lib/authenticity-token-protection.js";
import { OmniAuth } from "../lib/omniauth.js";

describe("OmniAuth::AuthenticityTokenProtection", () => {
  const describedClass = AuthenticityTokenProtection;
  let memo: { token?: string; session?: Record<string, unknown> };
  const token = () => (memo.token ??= AuthenticityToken.randomToken());
  const session = () => (memo.session ??= { csrf: token() });

  function envFor(method: string, params: Record<string, unknown> = {}): RackEnv {
    return {
      ...MockRequest.envFor("/auth/test", { ":method": method, ":params": params }),
      "rack.session": session(),
    };
  }

  beforeEach(() => {
    memo = {};
    vi.spyOn(OmniAuth.logger(), "warn").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe(".call", () => {
    it("accepts a request with a matching authenticity token", async () => {
      expect(await describedClass.call(envFor("POST", { authenticity_token: token() }))).toBeNull();
      expect(OmniAuth.logger().warn).not.toHaveBeenCalled();
    });

    it("accepts a safe request without a token", async () => {
      expect(await describedClass.call(envFor("GET"))).toBeNull();
    });

    it("raises an AuthenticityError and logs a warning for a request without a token", async () => {
      await expect(describedClass.call(envFor("POST"))).rejects.toThrow(
        new AuthenticityError("Forbidden"),
      );
      expect(OmniAuth.logger().warn).toHaveBeenCalledExactlyOnceWith(
        "Attack prevented by OmniAuth::AuthenticityTokenProtection",
      );
    });
  });

  describe("#call", () => {
    it("validates the request like #call!", async () => {
      const protection = new describedClass();

      expect(await protection.call(envFor("POST", { authenticity_token: token() }))).toBeNull();
      await expect(protection.call(envFor("POST"))).rejects.toThrow(
        new AuthenticityError("Forbidden"),
      );
    });
  });

  describe("#call!", () => {
    it("returns nil for an accepted request", async () => {
      expect(
        await new describedClass().callBang(envFor("POST", { authenticity_token: token() })),
      ).toBeNull();
    });

    it("raises an AuthenticityError with the configured message", async () => {
      const protection = new describedClass({ message: "Invalid token" });

      await expect(protection.callBang(envFor("POST"))).rejects.toThrow(
        new AuthenticityError("Invalid token"),
      );
    });

    it("instruments a rejected request", async () => {
      const instrumenter = { instrument: vi.fn() };
      const env = envFor("POST");

      await expect(new describedClass({ instrumenter }).callBang(env)).rejects.toThrow(
        AuthenticityError,
      );
      expect(instrumenter.instrument).toHaveBeenCalledWith("rack.protection", env);
      expect(env["rack.protection.attack"]).toBe("authenticitytokenprotection");
    });

    it("does not instrument an accepted request", async () => {
      const instrumenter = {
        instrument: () => {
          throw new Error("received unexpected message :instrument");
        },
      };

      await new describedClass({ instrumenter }).callBang(envFor("GET"));
    });

    it("raises an AuthenticityError and logs a warning when reacting with #deny", async () => {
      const protection = new describedClass({ reaction: "deny", message: "Invalid token" });

      await expect(protection.callBang(envFor("POST"))).rejects.toThrow(
        new AuthenticityError("Invalid token"),
      );
      expect(OmniAuth.logger().warn).toHaveBeenCalledExactlyOnceWith(
        "Attack prevented by OmniAuth::AuthenticityTokenProtection",
      );
    });

    it("returns the result of a custom reaction", async () => {
      const protection = new (class extends describedClass {
        reject(env: RackEnv): unknown {
          return [403, {}, [env["PATH_INFO"]]];
        }
      })({ reaction: "reject" });

      expect(await protection.callBang(envFor("POST"))).toEqual([403, {}, ["/auth/test"]]);
    });
  });
});
