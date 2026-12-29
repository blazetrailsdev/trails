import { URI } from "@blazetrails/addressable";
import { describe, expectTypeOf, it } from "vitest";

describe("URI", () => {
  it("parses a string into its parts", () => {
    const uri = URI.parse("http://example.com:80/path?q=1#frag");
    expectTypeOf(uri).toEqualTypeOf<URI>();
    expectTypeOf(uri.scheme).toEqualTypeOf<string | null>();
    expectTypeOf(uri.host).toEqualTypeOf<string | null>();
    expectTypeOf(uri.port).toEqualTypeOf<number | null>();
    expectTypeOf(uri.path).toEqualTypeOf<string>();
    expectTypeOf(uri.toString()).toEqualTypeOf<string>();
  });

  it("answers nil for nil", () => {
    expectTypeOf(URI.parse(null)).toEqualTypeOf<null>();
  });

  it("is built from its parts", () => {
    const uri = new URI({ scheme: "http", host: "example.com", queryValues: { q: 1 } });
    expectTypeOf(uri.queryValues()).toEqualTypeOf<Record<string, string | null> | null>();
    // @ts-expect-error Ruby raises TypeError: Can't convert Array into String.
    new URI({ host: ["example.com"] });
  });
});
