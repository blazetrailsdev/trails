import { Lint, MockRequest, type RackApp } from "@blazetrails/rack";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbProgname, setArg0 } from "@blazetrails/ruby-compat/process-adapter";
import { afterAll, describe, expect, it } from "vitest";
import { ProcTitle } from "../lib/contrib/proctitle.js";

describe("Rack::ProcTitle", () => {
  const arg0 = rbProgname();
  const progname = File.basename(arg0);
  const appname = File.basename(Dir.pwd());

  afterAll(() => setArg0(arg0));

  function procTitle(app: RackApp): Lint {
    return new Lint(new ProcTitle(app));
  }

  function simpleApp(body = ["Hello World!"]): RackApp {
    return async (_env) => [200, { "content-type": "text/plain" }, body];
  }

  it("should set the process title when created", () => {
    procTitle(simpleApp());
    expect(rbProgname()).toBe(`${progname} [${appname}] init ...`);
  });

  it("should set the process title on each request", async () => {
    const app = procTitle(simpleApp());
    const req = new MockRequest(app);
    for (let i = 0; i < 10; i++) await req.get("/hello");
    expect(rbProgname()).toBe(`${progname} [${appname}/80] (10) GET /hello`);
  });
});
