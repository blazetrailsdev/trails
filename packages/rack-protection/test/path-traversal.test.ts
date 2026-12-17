import type { RackEnv } from "@blazetrails/rack";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";

import { PathTraversal } from "../lib/index.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::PathTraversal", () => {
  const describedClass = PathTraversal;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  describe("escaping", () => {
    beforeEach(() => {
      h.mockApp((e: RackEnv) => [200, { "content-type": "text/plain" }, [e["PATH_INFO"]]]);
    });

    for (const path of ["/foo/bar", "/foo/bar/", "/", "/.f", "/a.x"]) {
      it(`does not touch ${rbInspect(path)}`, async () => {
        expect((await h.get(path)).body).toBe(path);
      });
    }

    for (const [a, b] of Object.entries({
      "/..": "/",
      "/a/../b": "/b",
      "/a/../b/": "/b/",
      "/a/.": "/a/",
      "/%2e.": "/",
      "/a/%2E%2e/b": "/b",
      "/a%2f%2E%2e%2Fb/": "/b/",
      "//": "/",
      "/%2fetc%2Fpasswd": "/etc/passwd",
    })) {
      it(`replaces ${rbInspect(a)} with ${rbInspect(b)}`, async () => {
        expect((await h.get(a)).body).toBe(b);
      });
    }

    it("should be able to deal with PATH_INFO = nil (fcgi?)", async () => {
      const app = new PathTraversal(() => 42);
      expect(await app.call({})).toBe(42);
    });
  });

  describe("PATH_INFO's encoding", () => {
    // PERMANENT-SKIP: docs/porting/strings.md, "A String has no encoding tag either".
    it.skip("should remain unchanged as ASCII-8BIT", async () => {
      const app = new PathTraversal((e: RackEnv) => [
        200,
        { "content-type": "text/plain" },
        [(e["PATH_INFO"] as { encoding: unknown }).encoding],
      ]);
      const body = ((await app.call({ PATH_INFO: "/" })) as unknown as string[][])[2][0];
      expect(body).toBe("ASCII-8BIT");
    });
  });
});
