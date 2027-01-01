import { Request, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UI } from "../../../lib/ui.js";
import { buildFlipper } from "../../support/spec-helpers.js";

const yielding = `export default async function () {
  this.outputBuffer = "<main>";
  this.outputBuffer += await this._();
  this.outputBuffer += "</main>";
  return this.outputBuffer;
}`;
const failing = `export default async function () {
  throw new Error("layout");
}`;
const inner = `export default async function () {
  this.outputBuffer = "key:" + this.params.key;
  return this.outputBuffer;
}`;

describe("Flipper::UI::Action", () => {
  let dir: string;
  let Search: typeof UI.Action;

  const run = (method: string, query = ""): Promise<RackResponse> => {
    const env: RackEnv = { REQUEST_METHOD: method, PATH_INFO: "/search", QUERY_STRING: query };
    return Search.run(buildFlipper(), new Request(env));
  };

  beforeEach(async () => {
    dir = Dir.mktmpdir();
    for (const [name, source] of Object.entries({ layout: yielding, search: inner })) {
      await File.writeAsync(File.join(dir, `${name}.tse`), "");
      await File.writeAsync(File.join(dir, `${name}.tse.js`), source);
    }
    Search = class extends UI.Action {
      static override viewsPath() {
        return new Pathname(dir);
      }
      get() {
        return this.viewResponse("search");
      }
      post() {
        return this.viewResponse("missing");
      }
    };
  });

  afterEach(() => FileUtils.rmRfAsync(dir));

  it("renders a view inside the layout", async () => {
    const [status, headers, body] = await run("GET", "key=a");
    expect(status).toBe(200);
    expect((headers as Record<string, string>)["content-type"]).toBe("text/html");
    expect(body).toEqual(["<main>key:a</main>"]);
  });

  it("renders the view where the layout yields, so the layout's own error comes first", async () => {
    await File.writeAsync(File.join(dir, "layout.tse.js"), failing);
    await expect(run("POST")).rejects.toThrow("layout");
  });

  it("sends upstream's Content-Security-Policy", async () => {
    const [, headers] = await run("GET");
    expect((headers as Record<string, string>)["content-security-policy"]).toBe(
      "        default-src 'none';        img-src 'self';        font-src 'self';" +
        "        script-src 'report-sample' 'self';        style-src 'self' 'unsafe-inline';" +
        "        style-src-attr 'unsafe-inline' ;        style-src-elem 'self';" +
        "        connect-src https://www.flippercloud.io;",
    );
  });

  it("raises for a missing template", async () => {
    await expect(run("POST")).rejects.toThrow(
      `Template does not exist: ${File.join(dir, "missing.tse")}`,
    );
  });

  it("answers 405 with the allowed methods", async () => {
    const [status, headers, body] = await run("DELETE");
    expect(status).toBe(405);
    expect((headers as Record<string, string>)["allow"]).toBe("HEAD, GET, POST");
    expect(body).toEqual(["Method Not Allowed"]);
  });

  it("raises for a route that is not set", () => {
    expect(() => Search.isRouteMatch("/")).toThrow(".route is not set");
  });
});
