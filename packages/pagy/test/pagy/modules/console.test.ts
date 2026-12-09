import { include, rbClassInheritedP } from "@blazetrails/ruby-compat/include";
import { beforeEach, describe, expect, it } from "vitest";

import { Pagy } from "../../../lib/index.js";
import { useTestCase } from "../../helpers/models.js";
import { range } from "../../helpers/models.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
interface MockContext {
  readonly params: Record<string, unknown>;
  readonly request: { baseUrl: string; path: string };
  readonly collection: typeof Pagy.Console.Collection;
}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class MockContext {}
include(MockContext, Pagy.Console);

describe("Pagy::Console", () => {
  useTestCase();

  let mockContext: MockContext;
  beforeEach(() => {
    mockContext = new MockContext();
  });

  describe("params", () => {
    it("returns the request params", () => {
      const result = mockContext.params;

      expect(result).toEqual({ example: "123" });
    });
  });

  describe("included", () => {
    it("includes Pagy::Paginator", () => {
      expect(rbClassInheritedP(MockContext, Pagy.Method)).toBeTruthy();
    });
  });

  describe("request", () => {
    it("returns an instance of the Request class", () => {
      const result = mockContext.request;

      expect(result).toBeExactInstanceOf(Object);
    });

    it("has a default base_url", () => {
      const result = mockContext.request.baseUrl;

      expect(result).toBe("http://www.example.com");
    });

    it("has a default path", () => {
      const result = mockContext.request.path;

      expect(result).toBe("/path");
    });
  });

  describe("collection", () => {
    it("returns an instance of the SeriesCollection class", () => {
      const result = new mockContext.collection();

      expect(result).toBeInstanceOf(Pagy.Console.Collection);
    });

    it("offsets and limits the collection correctly", () => {
      const result = new mockContext.collection().offset(5).limit(10);

      const expectedResult = range(6, 15);

      expect(result).toEqual(expectedResult);
    });
    it("returns the correct size for count", () => {
      const result = new mockContext.collection().count();

      expect(result).toBe(1000);
    });
  });
});
