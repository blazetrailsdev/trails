import { describe, expect, it } from "vitest";
import { Parameters } from "@blazetrails/actionpack";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Devise, ParameterSanitizer } from "../lib/index.js";

const User = { authenticationKeys: Devise.authenticationKeys };

describe("ParameterSanitizerTest", () => {
  function sanitizer(params: Record<string, unknown>): ParameterSanitizer {
    return new ParameterSanitizer(User, "user", new Parameters(params));
  }

  it("permits the default parameters for sign in", () => {
    const sanitized = sanitizer({ user: { email: "jose" } }).sanitize("signIn");

    expect(sanitized).toEqualRuby({ email: "jose" });
  });

  it("permits empty params when received not a hash", () => {
    const sanitized = sanitizer({ user: "string" }).sanitize("signIn");

    expect(sanitized).toEqualRuby({});
  });

  it("does not rise error when received string instead of hash", () => {
    const subject = sanitizer({ user: "string" });
    expect(() => subject.sanitize("signIn")).not.toThrow();
  });

  it("does not rise error when received nil instead of hash", () => {
    const subject = sanitizer({ user: null });
    expect(() => subject.sanitize("signIn")).not.toThrow();
  });

  it("permits empty params when received nil instead of hash", () => {
    const sanitized = sanitizer({ user: null }).sanitize("signIn");

    expect(sanitized).toEqualRuby({});
  });

  it("permits the default parameters for sign up", () => {
    const sanitized = sanitizer({ user: { email: "jose", role: "invalid" } }).sanitize("signUp");

    expect(sanitized).toEqualRuby({ email: "jose" });
  });

  it("permits the default parameters for account update", () => {
    const sanitized = sanitizer({ user: { email: "jose", role: "invalid" } }).sanitize(
      "accountUpdate",
    );

    expect(sanitized).toEqualRuby({ email: "jose" });
  });

  it("permits news parameters for an existing action", () => {
    const subject = sanitizer({ user: { username: "jose" } });
    subject.permit("signIn", { keys: ["username"] });
    const sanitized = subject.sanitize("signIn");

    expect(sanitized).toEqualRuby({ username: "jose" });
  });

  it("permits news parameters for an existing action with a block", () => {
    const subject = sanitizer({ user: { username: "jose" } });
    subject.permit("signIn", (user) => user.permit("username"));

    const sanitized = subject.sanitize("signIn");

    expect(sanitized).toEqualRuby({ username: "jose" });
  });

  it("permit parameters for new actions", () => {
    const subject = sanitizer({ user: { email: "jose@omglol", name: "Jose" } });
    subject.permit("inviteUser", { keys: ["email", "name"] });

    const sanitized = subject.sanitize("inviteUser");

    expect(sanitized).toEqualRuby({ email: "jose@omglol", name: "Jose" });
  });

  it("fails when we do not have any permitted parameters for the action", () => {
    const subject = sanitizer({ user: { email: "jose", password: "invalid" } });

    expect(() => subject.sanitize("unknown")).toThrow(NotImplementedError);
  });

  it("removes permitted parameters", () => {
    const subject = sanitizer({ user: { email: "jose@omglol", username: "jose" } });

    subject.permit("signIn", { keys: ["username"], except: ["email"] });
    const sanitized = subject.sanitize("signIn");

    expect(sanitized).toEqualRuby({ username: "jose" });
  });
});
