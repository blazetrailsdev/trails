import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../lib/index.js";
import { useTestCase } from "../../helpers/models.js";

describe("Pagy::OptionError Specs", () => {
  useTestCase();

  it("inherits from ArgumentError", () => {
    expect(Object.getPrototypeOf(Pagy.OptionError)).toBe(ArgumentError);
  });

  it("initializes with pagy, option, description, and value", () => {
    const pagyMock = {};
    const error = new Pagy.OptionError(pagyMock, "limit", "to be > 0", 0);

    expect(error.pagy).toBe(pagyMock);
    expect(error.option).toBe("limit");
    expect(error.value).toBe(0);
    expect(error.message).toBe("expected :limit to be > 0; got 0");
  });
});

describe("Pagy::RangeError Specs", () => {
  useTestCase();

  it("inherits from OptionError", () => {
    expect(Object.getPrototypeOf(Pagy.RangeError)).toBe(Pagy.OptionError);
  });

  it("behaves like OptionError", () => {
    const error = new Pagy.RangeError(null, "page", "to be < 10", 11);
    expect(error.message).toBe("expected :page to be < 10; got 11");
  });
});

describe("Pagy::TrailsI18nLoadError Specs", () => {
  useTestCase();

  it("inherits from LoadError", () => {
    expect(Object.getPrototypeOf(Pagy.TrailsI18nLoadError)).toBe(LoadError);
  });
});

describe("Pagy::InternalError Specs", () => {
  useTestCase();

  it("inherits from StandardError", () => {
    expect(Object.getPrototypeOf(Pagy.InternalError)).toBe(StandardError);
  });
});
