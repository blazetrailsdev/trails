import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it, beforeEach } from "vitest";
import { Proxy } from "../lib/index.js";
import type { Errors } from "../lib/errors.js";

describe("Warden::Proxy::Errors", () => {
  let errors: Errors;

  beforeEach(() => {
    errors = new Proxy.Errors();
  });

  it("should report that it is empty on first creation", () => {
    expect(errors).toBeEmpty();
  });

  it("should continue to report that it is empty even after being checked", () => {
    errors.on("foo");
    expect(errors).toBeEmpty();
  });

  it("should add an error", () => {
    errors.add("login", "Login or password incorrect");
    expect(errors.methodMissing("fetch", "login")).toEqual(["Login or password incorrect"]);
  });

  it("should allow many errors to be added to the same field", () => {
    errors.add("login", "bad 1");
    errors.add("login", "bad 2");
    expect(errors.on("login")).toEqual(["bad 1", "bad 2"]);
  });

  it("should give the full messages for an error", () => {
    errors.add("login", "login wrong");
    errors.add("password", "password wrong");
    for (const msg of ["password wrong", "login wrong"]) {
      expect(errors.fullMessages()).toContain(msg);
    }
  });

  it("should return the error for a specific field / label", () => {
    errors.add("login", "wrong");
    expect(errors.on("login")).toEqual(["wrong"]);
  });

  it("should return nil for a specific field if it's not been set", () => {
    expect(errors.on("not_there")).toBeNull();
  });
});
