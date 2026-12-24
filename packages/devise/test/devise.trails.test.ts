import { afterAll, describe, expect, it, vi } from "vitest";
import {
  HashWithIndifferentAccess,
  classAttribute,
  type Autoload,
} from "@blazetrails/activesupport";
import { constSet, extend } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { File } from "@blazetrails/ruby-compat/file";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { Parameters } from "@blazetrails/actionpack";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  Devise,
  Mapping,
  Models,
  ParameterFilter,
  ParameterSanitizer,
  TimeInflector,
  TokenGenerator,
} from "../lib/index.js";
import { Helpers as MailersHelpers } from "../lib/mailers/helpers.js";

describe("Devise module registry", () => {
  it("registers the gem's modules in Devise::ALL order", () => {
    expect(Devise.ALL).toEqual([
      "databaseAuthenticatable",
      "rememberable",
      "omniauthable",
      "recoverable",
      "registerable",
      "validatable",
      "confirmable",
      "lockable",
      "timeoutable",
      "trackable",
    ]);
    expect(Devise.STRATEGIES).toEqual({
      databaseAuthenticatable: "databaseAuthenticatable",
      rememberable: "rememberable",
    });
    expect(Devise.NO_INPUT).toEqual(["rememberable"]);
    expect(Devise.ROUTES.registerable).toBe("registration");
    expect(Devise.URL_HELPERS.registration).toEqual([null, "new", "edit", "cancel"]);
    expect(Devise.URL_HELPERS.password).toEqual([null, "new", "edit"]);
    expect(Devise.CONTROLLERS.omniauthable).toBe("omniauthCallbacks");
  });

  it("inserts a module at the given position and rejects unknown options", async () => {
    Devise.addModule("papaya", { insertAt: 0 });
    expect(Devise.ALL[0]).toBe("papaya");
    Devise.ALL.splice(0, 1);
    expect(() => Devise.addModule("papaya", { nope: true } as never)).toThrow(/Unknown key: :nope/);
    for (const route of [1, ["session"]]) {
      expect(() => Devise.addModule("papaya", { route: route as never })).toThrow(
        ":route should be true, a Symbol or a Hash",
      );
      Devise.ALL.splice(Devise.ALL.indexOf("papaya"), 1);
    }
    const autoloads = (Devise.Models as unknown as Autoload.Autoload)._autoloads!;
    expect(await autoloads.DatabaseAuthenticatable()).toBe(
      "devise/models/database_authenticatable",
    );
  });

  it("generates a url-safe friendly token without ambiguous characters", () => {
    const token = Devise.friendlyToken();
    expect(token).toHaveLength(20);
    expect(token).not.toMatch(/[lIO0]/);
  });
});

describe("Devise load path", () => {
  it("puts the gem's lib on the load path so its generators resolve", async () => {
    const lib = File.expandPath(decodeURIComponent(new URL("../lib/", import.meta.url).pathname));
    expect(LOAD_PATH).toContain(lib);
    expect(await File.isExistAsync(File.join(lib, "generators/devise/install-generator.ts"))).toBe(
      true,
    );
  });
});

describe("Devise::Mapping", () => {
  class DeviseTrailsAccount {}
  classAttribute.call(DeviseTrailsAccount, "deviseModules", { default: ["confirmable"] });
  constSet(TopLevel, "DeviseTrailsAccount", DeviseTrailsAccount);
  afterAll(() => {
    delete (TopLevel as Record<string, unknown>).DeviseTrailsAccount;
  });

  it("derives its names and paths from the resource and options", () => {
    const mapping = new Mapping("accounts", {
      as: "publisher",
      pathPrefix: "/api/",
      className: "DeviseTrailsAccount",
    });
    expect(mapping.to).toBe(DeviseTrailsAccount);
    expect(mapping.scopedPath).toBe("publisher/accounts");
    expect(mapping.singular).toBe("publisher_account");
    expect(mapping.name).toBe("publisher_account");
    expect(mapping.fullpath).toBe("/api/accounts");
    expect(mapping.controllers.get("sessions")).toBe("devise/sessions");
    expect(mapping.pathNames.get("registration")).toBe("");
    expect(mapping.controllers.get("omniauthCallbacks")).toBe("devise/omniauth_callbacks");
    expect(new Mapping("accounts", { className: DeviseTrailsAccount }).className).toBe(
      "DeviseTrailsAccount",
    );
  });

  it("defines a predicate per registered module", () => {
    const mapping = new Mapping("devise_trails_accounts", {});
    const predicates = mapping as unknown as Record<string, () => boolean>;
    expect(predicates.isConfirmable()).toBe(true);
    expect(predicates.isLockable()).toBe(false);
    expect(mapping.routes).toEqual(["confirmation"]);
    expect(mapping.isAuthenticatable()).toBe(false);
  });
});

describe("Devise::Models.config", () => {
  it("reads the class value, then the superclass, then Devise", () => {
    const ClassMethods = {};
    Models.config(ClassMethods, "stretches");
    class Parent {}
    extend(Parent, ClassMethods);
    class Child extends Parent {}
    const [parent, child] = [Parent, Child] as unknown as { stretches: number }[];
    expect(child.stretches).toBe(Devise.stretches);
    parent.stretches = 3;
    expect(child.stretches).toBe(3);
    child.stretches = 4;
    expect([parent.stretches, child.stretches]).toEqual([3, 4]);
    expect((ClassMethods as { availableConfigs?: string[] }).availableConfigs).toEqual([
      "stretches",
    ]);
  });
});

describe("Devise::ParameterFilter", () => {
  it("stringifies, downcases and strips the configured keys", () => {
    const filter = new ParameterFilter(["email"], ["email", "login"]);
    expect(filter.filter({ email: " Foo@Bar.com ", login: " A ", id: 1 })).toEqual({
      email: "foo@bar.com",
      login: "A",
      id: "1",
    });
    expect(filter.stringifyParams("raw")).toBe("raw");
    const parsed = Object.assign(Object.create(null) as Record<string, unknown>, { token: ["x"] });
    expect(filter.stringifyParams(parsed).token).toBe('["x"]');
    expect(filter.filter({ login: "\u00a0A\u00a0" })).toEqual({ login: "\u00a0A\u00a0" });
  });

  it("filters a HashWithIndifferentAccess in a copy and leaves Parameters alone", () => {
    const filter = new ParameterFilter(["email"], ["email"]);
    const conditions = new HashWithIndifferentAccess({ email: " A@B.com ", id: 1 });
    const filtered = filter.filter(conditions) as HashWithIndifferentAccess;
    expect(filtered).toBeInstanceOf(HashWithIndifferentAccess);
    expect(filtered.get("email")).toBe("a@b.com");
    expect(filtered.get("id")).toBe("1");
    expect(conditions.get("email")).toBe(" A@B.com ");
    const params = new Parameters({ email: 1 });
    expect(filter.stringifyParams(params)).toBe(params);
    expect(params.get("email")).toBe(1);
  });
});

describe("Devise::ParameterSanitizer", () => {
  const resource = { authenticationKeys: ["email"] };
  const sanitizer = (params: Record<string, unknown>) =>
    new ParameterSanitizer(resource, "user", new Parameters(params));
  const toObject = (sanitized: unknown) => ({ ...(sanitized as { toHash(): object }).toHash() });

  it("permits the authentication keys and the action's defaults", () => {
    const sanitized = sanitizer({ user: { email: "jose", role: "invalid", password: "x" } });
    expect(toObject(sanitized.sanitize("signUp"))).toEqual({ email: "jose", password: "x" });
  });

  it("answers empty params when the resource params are not a hash", () => {
    expect(toObject(sanitizer({ user: "string" }).sanitize("signIn"))).toEqual({});
    expect(toObject(sanitizer({ user: null }).sanitize("signIn"))).toEqual({});
  });

  it("adds and removes keys, and takes a block", () => {
    const withKeys = sanitizer({ user: { email: "jose@omglol", username: "jose" } });
    withKeys.permit("signIn", { keys: ["username"], except: ["email"] });
    expect(toObject(withKeys.sanitize("signIn"))).toEqual({ username: "jose" });

    const withBlock = sanitizer({ user: { username: "jose" } });
    withBlock.permit("signIn", (user) => user.permit("username"));
    expect(toObject(withBlock.sanitize("signIn"))).toEqual({ username: "jose" });

    const authKeysHash = new ParameterSanitizer(
      { authenticationKeys: { login: true } },
      "user",
      new Parameters({ user: { login: "jose", email: "x" } }),
    );
    expect(toObject(authKeysHash.sanitize("signIn"))).toEqual({ login: "jose" });
  });

  it("raises NotImplementedError for an action with no permitted parameters", () => {
    expect(() => sanitizer({ user: { email: "jose" } }).sanitize("unknown")).toThrow(
      NotImplementedError,
    );
    expect(() => sanitizer({ user: { email: "jose" } }).sanitize("unknown")).toThrow(
      /devise_parameter_sanitizer\.permit\(:unknown, keys: \[:param1, :param2, :param3\]\)/,
    );
  });
});

describe("Devise::TimeInflector", () => {
  it("delegates time_ago_in_words to its instance", () => {
    expect(TimeInflector.instance).toBeInstanceOf(TimeInflector);
    vi.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") });
    try {
      expect(TimeInflector.timeAgoInWords(new Date("2026-01-01T11:57:00Z"))).toBe("3 minutes");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Devise::Encryptor", () => {
  const klass = { pepper: "blahblah", stretches: 4 };

  it("verifies a digest Ruby's bcrypt produced for the peppered password", () => {
    const rubyDigest = "$2a$04$.y.3N81.5pviH/GFfMPokuNKaSs.V8WC4ahU3nOtyDLoNWeFiKcgq";
    expect(Devise.Encryptor!.compare(klass, rubyDigest, "super secret")).toBe(true);
    expect(Devise.Encryptor!.compare(klass, rubyDigest, "super secrets")).toBe(false);
    expect(Devise.Encryptor!.compare({ ...klass, pepper: null }, rubyDigest, "super secret")).toBe(
      false,
    );
    expect(Devise.Encryptor!.compare(klass, "", "super secret")).toBe(false);
  });

  it("accepts a trails digest that Ruby's bcrypt verified", () => {
    const trailsDigest = "$2a$04$GP52pCOkoJKOi9zqU.RLVe7GimzKRgvLf1IlsuOLWKMtPbMSIpv9e";
    expect(Devise.Encryptor!.compare(klass, trailsDigest, "super secret")).toBe(true);
  });

  it("peppers a nil password as the empty string", () => {
    const digest = Devise.Encryptor!.digest(klass, null);
    expect(Devise.Encryptor!.compare(klass, digest, "")).toBe(true);
  });

  it("round-trips its own digest at the class's cost", () => {
    const digest = Devise.Encryptor!.digest(klass, "super secret");
    expect(digest).toMatch(/^\$2[ab]\$04\$/);
    expect(Devise.Encryptor!.compare(klass, digest, "super secret")).toBe(true);
  });
});

describe("Devise::TokenGenerator", () => {
  const keyGenerator = { generateKey: (salt: string) => `key for ${salt}` };

  it("digests with HMAC-SHA256 keyed per column", () => {
    const generator = new TokenGenerator(keyGenerator);
    expect(generator.digest(null, "reset_password_token", "abc")).toBe(
      "885d2931acec0dc0eb0afdc05c9596b2ad22065dc5fd3b04f8a5221350d60609",
    );
    expect(generator.digest(null, "reset_password_token", "")).toBe(false);
  });

  it("regenerates until the encrypted token is unused", async () => {
    const generator = new TokenGenerator(keyGenerator);
    const seen: unknown[] = [];
    const klass = {
      toAdapter: () => ({
        findFirst: async (conditions: Record<string, unknown>) => {
          seen.push(conditions.confirmation_token);
          return seen.length === 1 ? {} : null;
        },
      }),
    };
    const [raw, enc] = await generator.generate(klass, "confirmation_token");
    expect(seen).toHaveLength(2);
    expect(enc).toBe(seen[1]);
    expect(generator.digest(null, "confirmation_token", raw)).toBe(enc);
  });
});

describe("Devise::Mailers::Helpers", () => {
  it("looks a multi-word scope up in its kebab-case mailer directory", () => {
    const mailer = {
      constructor: { isScopedViews: () => true },
      _deviseMapping: { scopedPath: "password_users" },
      _prefixes: () => ["devise/mailer"],
    };
    expect(MailersHelpers.prototype.templatePaths.call(mailer as never)).toEqual([
      "password-users/mailer",
      "devise/mailer",
    ]);
  });
});

describe("Encryptor with a pepper", () => {
  const klass = { pepper: "pepper", stretches: 1 };

  it("compares an array by its Ruby to_s, not as the value it holds", () => {
    const hashed = Devise.Encryptor!.digest(klass, "secret");
    expect(Devise.Encryptor!.compare(klass, hashed, "secret")).toBe(true);
    expect(Devise.Encryptor!.compare(klass, hashed, ["secret"] as never)).toBe(false);
  });

  it("reads a nil password as an empty string", () => {
    const hashed = Devise.Encryptor!.digest(klass, null);
    expect(Devise.Encryptor!.compare(klass, hashed, "")).toBe(true);
  });
});
