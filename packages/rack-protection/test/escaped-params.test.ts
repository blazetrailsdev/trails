import { Request, type RackEnv } from "@blazetrails/rack";
import { UploadedFile } from "@blazetrails/rack-test";
import { File } from "@blazetrails/ruby-compat/file";
import { beforeEach, describe, expect, it } from "vitest";

import { EscapedParams } from "../lib/index.js";
import { anyRackApplication } from "./support/shared-examples.js";
import { SpecHelpers } from "./support/spec-helpers.js";

describe("Rack::Protection::EscapedParams", () => {
  const describedClass = EscapedParams;
  let h: SpecHelpers;

  beforeEach(() => {
    h = new SpecHelpers(describedClass);
  });

  anyRackApplication(() => h);

  describe("escaping", () => {
    it("escapes html entities", async () => {
      h.mockApp((env: RackEnv) => {
        const request = new Request(env);
        return [200, { "content-type": "text/plain" }, [request.params["foo"]]];
      });
      await h.get("/", { foo: "<bar>" });
      expect(h.body()).toBe("&lt;bar&gt;");
    });

    it("leaves normal params untouched", async () => {
      h.mockApp((env: RackEnv) => {
        const request = new Request(env);
        return [200, { "content-type": "text/plain" }, [request.params["foo"]]];
      });
      await h.get("/", { foo: "bar" });
      expect(h.body()).toBe("bar");
    });

    it("copes with nested arrays", async () => {
      h.mockApp((env: RackEnv) => {
        const request = new Request(env);
        return [200, { "content-type": "text/plain" }, [request.params["foo"]["bar"]]];
      });
      await h.get("/", { foo: { bar: "<bar>" } });
      expect(h.body()).toBe("&lt;bar&gt;");
    });

    it("leaves cache-breaker params untouched", async () => {
      h.mockApp((_env: RackEnv) => [200, { "content-type": "text/plain" }, ["hi"]]);

      await h.get("/?95df8d9bf5237ad08df3115ee74dcb10");
      expect(h.body()).toBe("hi");
    });

    it("leaves TempFiles untouched", async () => {
      h.mockApp((env: RackEnv) => {
        const request = new Request(env);
        return [
          200,
          { "content-type": "text/plain" },
          [
            `${request.params["file"].filename}\n${new TextDecoder().decode(request.params["file"].tempfile.read())}\n${request.params["other"]}`,
          ],
        ];
      });

      const tempFile = File.open("_escaped_params_tmp_file", "w");
      try {
        tempFile.write("hello world");
        tempFile.close();

        await h.post("/", { file: new UploadedFile(tempFile.path()!), other: "<bar>" });
        expect(h.body()).toBe("_escaped_params_tmp_file\nhello world\n&lt;bar&gt;");
      } finally {
        File.unlink(tempFile.path()!);
      }
    });
  });
});
