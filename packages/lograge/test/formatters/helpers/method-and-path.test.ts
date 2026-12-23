import { describe, expect, it } from "vitest";
import { extend } from "@blazetrails/ruby-compat/include";
import { MethodAndPath } from "../../../lib/formatters/helpers/method-and-path.js";

describe("Lograge::Formatters::Helpers::MethodAndPath", () => {
  describe("#method_and_path_string", () => {
    const instance = extend({}, MethodAndPath) as typeof MethodAndPath;

    const methodAndPathString = (data: Record<string, unknown>) =>
      instance.methodAndPathString(data);

    describe("when both 'method' and 'path' fields are blank", () => {
      const data = {};

      it("returns single space", () => {
        expect(methodAndPathString(data)).toEqual(" ");
      });
    });

    describe("when 'method' field is present", () => {
      const data = { method: "GET" };

      it("returns 'method' value surrounded with spaces", () => {
        expect(methodAndPathString(data)).toEqual(" GET ");
      });
    });

    describe("when 'path' field is present", () => {
      const data = { path: "/foo" };

      it("returns 'path' value surrounded by spaces", () => {
        expect(methodAndPathString(data)).toEqual(" /foo ");
      });
    });

    describe("when both 'method' and path' fields are present", () => {
      const data = { method: "index", path: "/foo" };

      it("returns string surrounded by spaces with both fields separated with a space ", () => {
        expect(methodAndPathString(data)).toEqual(" index /foo ");
      });
    });
  });
});
