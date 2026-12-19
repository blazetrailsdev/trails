import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthHash } from "../lib/auth-hash.js";
import { Configuration, OmniAuth } from "../lib/omniauth.js";
import "./helper.js";

type Phase = ReturnType<Configuration["onFailure"]>;
type AnyAuth = AuthHash & { uid: unknown; info: { name: unknown; email: unknown } };

function plain(value: unknown): unknown {
  const hash =
    typeof (value as { toHash?: unknown } | null)?.toHash === "function"
      ? (value as { toHash(): unknown }).toHash()
      : value;
  return hash instanceof Map ? Object.fromEntries([...hash].map(([k, v]) => [k, plain(v)])) : hash;
}

describe("OmniAuth::Configuration", () => {
  const describedClass = Configuration;
  const statics = Configuration as unknown as { _defaults: Record<string, unknown> | null };

  describe(".defaults", () => {
    let oldDefaults: Record<string, unknown> | null;
    beforeEach(() => {
      oldDefaults = statics._defaults;
      statics._defaults = null;
    });
    afterEach(() => {
      statics._defaults = oldDefaults;
    });

    it("is a hash of default configuration", () => {
      const defaults = describedClass.defaults();
      const { logger, mockAuth, ...rest } = defaults as Record<string, unknown> & {
        mockAuth: Record<string, unknown>;
      };
      expect(rest).toEqual({
        camelizations: {},
        pathPrefix: "/auth",
        onFailure: OmniAuth.FailureEndpoint,
        failureRaiseOutEnvironments: ["development"],
        requestValidationPhase: OmniAuth.AuthenticityTokenProtection,
        beforeRequestPhase: null,
        afterRequestPhase: null,
        allowedHosts: null,
        beforeCallbackPhase: null,
        beforeOptionsPhase: null,
        formCss: OmniAuth.Form.DEFAULT_CSS,
        testMode: false,
        allowedRequestMethods: ["post"],
        silenceGetWarning: false,
        maxRememberedSignIns: 3,
        maxRememberedParamsBytesize: 512,
      });
      expect(Object.keys(mockAuth)).toEqual(["default"]);
      expect(plain(mockAuth["default"])).toEqual({
        provider: "default",
        uid: "1234",
        info: { name: "Example User" },
      });
      expect(mockAuth["default"]?.constructor).toBe(OmniAuth.AuthHash);
      expect((logger as Logger).constructor).toBe(Logger);
      expect((logger as Logger).progname).toBe("omniauth");
    });

    it("is memoized", () => {
      expect(describedClass.defaults()).toBe(describedClass.defaults());
    });
  });

  describe(".default_logger", () => {
    it("logs to stdout as omniauth", () => {
      const log = vi.spyOn(stdout, "write").mockImplementation(() => 0 as never);
      try {
        describedClass.defaultLogger().info("hello");
        expect(log.mock.calls.map((c) => String(c[0])).join("")).toMatch(
          /INFO -- omniauth: hello$/m,
        );
      } finally {
        log.mockRestore();
      }
    });
  });

  describe("#initialize", () => {
    it("applies every default", () => {
      const config = new (describedClass as unknown as new () => Configuration)();
      for (const [key, value] of Object.entries(describedClass.defaults())) {
        const reader = (config as unknown as Record<string, unknown>)[key];
        expect(typeof reader === "function" ? (reader as () => unknown).call(config) : reader).toBe(
          value,
        );
      }
    });
  });

  let oldPathPrefix: string | null;
  let oldOnFailure: Phase;
  let oldBeforeCallbackPhase: Phase;
  let oldBeforeOptionsPhase: Phase;
  let oldBeforeRequestPhase: Phase;
  let oldAfterRequestPhase: Phase;
  let oldRequestValidationPhase: Phase;
  let oldMockAuth: Record<string, AuthHash>;
  let oldCamelizations: Record<string, string>;

  beforeEach(() => {
    const config = OmniAuth.config();
    oldPathPrefix = config.pathPrefix;
    oldOnFailure = config.onFailure();
    oldBeforeCallbackPhase = config.beforeCallbackPhase();
    oldBeforeOptionsPhase = config.beforeOptionsPhase();
    oldBeforeRequestPhase = config.beforeRequestPhase();
    oldAfterRequestPhase = config.afterRequestPhase();
    oldRequestValidationPhase = config.requestValidationPhase();
    oldMockAuth = config.mockAuth;
    oldCamelizations = config.camelizations;
    config.mockAuth = { ...oldMockAuth };
    config.camelizations = { ...oldCamelizations };
  });

  afterEach(() => {
    OmniAuth.configure((config) => {
      config.pathPrefix = oldPathPrefix;
      config.setOnFailure(oldOnFailure);
      config.setBeforeCallbackPhase(oldBeforeCallbackPhase);
      config.setBeforeOptionsPhase(oldBeforeOptionsPhase);
      config.setBeforeRequestPhase(oldBeforeRequestPhase);
      config.setAfterRequestPhase(oldAfterRequestPhase);
      config.setRequestValidationPhase(oldRequestValidationPhase);
      config.mockAuth = oldMockAuth;
      config.camelizations = oldCamelizations;
    });
  });

  it("is able to set the path", () => {
    OmniAuth.configure((config) => {
      config.pathPrefix = "/awesome";
    });

    expect(OmniAuth.config().pathPrefix).toBe("/awesome");
  });

  it("is able to set the on_failure rack app", () => {
    OmniAuth.configure((config) => config.onFailure(() => "yoyo"));

    expect((OmniAuth.config().onFailure() as () => unknown)()).toBe("yoyo");
  });

  it("is able to set hook on option_call", () => {
    OmniAuth.configure((config) => config.beforeOptionsPhase(() => "yoyo"));
    expect((OmniAuth.config().beforeOptionsPhase() as () => unknown)()).toBe("yoyo");
  });

  it("is able to set hook on request_call", () => {
    OmniAuth.configure((config) => config.beforeRequestPhase(() => "heyhey"));
    expect((OmniAuth.config().beforeRequestPhase() as () => unknown)()).toBe("heyhey");
  });

  it("is able to set hook on callback_call", () => {
    OmniAuth.configure((config) => config.beforeCallbackPhase(() => "heyhey"));
    expect((OmniAuth.config().beforeCallbackPhase() as () => unknown)()).toBe("heyhey");
  });

  it("is able to set hook on after_request_phase", () => {
    OmniAuth.configure((config) => config.afterRequestPhase(() => "byebye"));
    expect((OmniAuth.config().afterRequestPhase() as () => unknown)()).toBe("byebye");
  });

  it("is able to set request_validation_phase", () => {
    OmniAuth.configure((config) => config.requestValidationPhase(() => "validated"));
    expect((OmniAuth.config().requestValidationPhase() as () => unknown)()).toBe("validated");
  });

  describe("mock auth", () => {
    let authHash: Record<string, unknown>;
    let originalAuthHash: Record<string, unknown>;
    beforeEach(() => {
      authHash = { uid: "12345", info: { name: "Joe", email: "joe@example.com" } };
      originalAuthHash = structuredClone(authHash);

      OmniAuth.config().addMock("facebook", authHash);
    });

    it("default is AuthHash", () => {
      OmniAuth.configure((config) => {
        expect(config.mockAuth["default"]).toBeInstanceOf(OmniAuth.AuthHash);
      });
    });

    it("facebook is AuthHash", () => {
      OmniAuth.configure((config) => {
        expect(config.mockAuth["facebook"]).toBeInstanceOf(OmniAuth.AuthHash);
      });
    });

    it("sets facebook attributes", () => {
      OmniAuth.configure((config) => {
        const facebook = config.mockAuth["facebook"] as AnyAuth;
        expect(facebook.uid).toBe("12345");
        expect(facebook.info.name).toBe("Joe");
        expect(facebook.info.email).toBe("joe@example.com");
      });
    });

    it("does not mutate given auth hash", () => {
      OmniAuth.configure(() => {
        expect(authHash).toEqual(originalAuthHash);
      });
    });
  });

  describe("#add_mock", () => {
    it("stores and returns the merged mock under the provider symbol", () => {
      const mock = OmniAuth.config().addMock("twitter", { uid: "42" });
      expect(plain(mock)).toEqual({
        provider: "twitter",
        uid: "42",
        info: { name: "Example User" },
      });
      expect(mock.constructor).toBe(OmniAuth.AuthHash);
      expect(OmniAuth.config().mockAuth["twitter"]).toBe(mock);
    });

    it("stores the provider name as a string", () => {
      expect(OmniAuth.config().addMock("github").get("provider")).toBe("github");
    });

    it("uses the default mock when no auth hash is given", () => {
      expect(plain(OmniAuth.config().addMock("github"))).toEqual({
        provider: "github",
        uid: "1234",
        info: { name: "Example User" },
      });
    });

    it("stringifies keys when the default mock is a plain Hash", () => {
      const defaultMock = new Hash<string, unknown>();
      defaultMock.set("provider", "default");
      defaultMock.set("uid", "1234");
      (OmniAuth.config().mockAuth as Record<string, unknown>)["default"] = defaultMock;
      const info = new (class extends Hash<string, unknown> {})();
      info.set("name", "Joe");
      const mock = OmniAuth.config().addMock("facebook", {
        uid: "5",
        info,
        extra: { raw: "data" },
      });
      expect(Object.fromEntries((mock as unknown as Hash<string, unknown>).entries())).toEqual({
        provider: "facebook",
        uid: "5",
        info: expect.anything(),
        extra: { raw: "data" },
      });
      expect(Object.fromEntries((mock.get("info") as Hash<string, unknown>).entries())).toEqual({
        name: "Joe",
      });
    });
  });

  describe("#max_remembered_sign_ins", () => {
    let originalValue: number;
    beforeEach(() => {
      originalValue = OmniAuth.config().maxRememberedSignIns;
    });
    afterEach(() => {
      OmniAuth.config().maxRememberedSignIns = originalValue;
    });

    it("raises an error if set to less than 1", () => {
      expect(() => {
        OmniAuth.config().maxRememberedSignIns = 0;
      }).toThrow(new ArgumentError("max_remembered_sign_ins must be an Integer of at least 1"));
    });

    it("raises an error if set to something other than an Integer", () => {
      for (const value of [null, 2.5, "5"]) {
        expect(() => {
          OmniAuth.config().maxRememberedSignIns = value as number;
        }).toThrow(new ArgumentError("max_remembered_sign_ins must be an Integer of at least 1"));
      }
    });

    it("accepts values greater than or equal to 1", () => {
      OmniAuth.config().maxRememberedSignIns = 1;
      expect(OmniAuth.config().maxRememberedSignIns).toBe(1);
    });
  });

  describe("#max_remembered_params_bytesize", () => {
    let originalValue: number;
    beforeEach(() => {
      originalValue = OmniAuth.config().maxRememberedParamsBytesize;
    });
    afterEach(() => {
      OmniAuth.config().maxRememberedParamsBytesize = originalValue;
    });

    it("raises an error if set to less than 0", () => {
      expect(() => {
        OmniAuth.config().maxRememberedParamsBytesize = -1;
      }).toThrow(
        new ArgumentError("max_remembered_params_bytesize must be an Integer of at least 0"),
      );
    });

    it("raises an error if set to something other than an Integer", () => {
      for (const value of [null, 1.5, "5"]) {
        expect(() => {
          OmniAuth.config().maxRememberedParamsBytesize = value as number;
        }).toThrow(
          new ArgumentError("max_remembered_params_bytesize must be an Integer of at least 0"),
        );
      }
    });

    it("accepts values greater than or equal to 0", () => {
      OmniAuth.config().maxRememberedParamsBytesize = 0;
      expect(OmniAuth.config().maxRememberedParamsBytesize).toBe(0);
    });
  });

  describe("#add_camelization", () => {
    it("stores the camelization with string keys and values", () => {
      expect(OmniAuth.config().addCamelization("oauth", "OAuth")).toBe("OAuth");
      expect(OmniAuth.config().camelizations).toEqual({ ...oldCamelizations, oauth: "OAuth" });
    });
  });
});
