import { describe, it, expect } from "vitest";
import { Hash, StringIO } from "@blazetrails/ruby-compat";
import { MockRequest, Multipart } from "@blazetrails/rack";
import { Utils } from "../lib/utils.js";
import { MULTIPART_BOUNDARY, Session } from "../lib/test.js";
import { UploadedFile } from "../lib/uploaded-file.js";

function hash(pairs: [string, unknown][]): Hash<string, unknown> {
  const h = new Hash<string, unknown>();
  for (const [k, v] of pairs) h.set(k, v);
  return h;
}

describe("Rack::Test::Utils with a ruby-compat Hash", () => {
  it("build_nested_query walks a Hash as it walks a plain object", () => {
    expect(Utils.buildNestedQuery(hash([["a", hash([["b", [1, 2]]])]]))).toBe(
      Utils.buildNestedQuery({ a: { b: [1, 2] } }),
    );
  });

  it("build_multipart accepts a Hash and finds an upload nested in one", () => {
    const file = new UploadedFile(new StringIO("hi"), "text/plain", false, {
      originalFilename: "f.txt",
    });
    const data = Utils.buildMultipart(
      hash([
        ["a", hash([["file", file]])],
        ["b", "c"],
        ["d", [hash([["id", "1"]]), hash([["id", "2"]])]],
      ]),
    );
    const env = MockRequest.envFor("/", {
      CONTENT_TYPE: `multipart/form-data; boundary=${MULTIPART_BOUNDARY}`,
      CONTENT_LENGTH: String(data!.length),
      ":input": new StringIO(data!),
    });
    const params = Multipart.parseMultipart(env)!;
    expect(params["b"]).toBe("c");
    expect(params["a"]["file"]["filename"]).toBe("f.txt");
    expect(params["d"]).toEqual([{ id: "1" }, { id: "2" }]);
  });

  it("build_multipart answers nil for a Hash with no upload", () => {
    expect(Utils.buildMultipart(hash([["a", "b"]]))).toBeNull();
  });

  it("a Hash of params is encoded as the request body", async () => {
    const session = new Session(() => [200, {}, []]);
    await session.post("/", hash([["a", "b"]]));
    expect(session.lastRequest().POST).toEqual({ a: "b" });
    await session.post("/", new Hash());
    expect(session.lastRequest().POST).toEqual({});
  });
});
