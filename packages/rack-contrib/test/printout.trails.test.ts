import { MockRequest, type RackApp } from "@blazetrails/rack";
import type {} from "@blazetrails/vitest-matchers";
import { expect, it } from "vitest";
import { Printout } from "../lib/contrib/printout.js";

it("prints the environment, the response and its body, and returns the response", async () => {
  const app: RackApp = async (_env) => [200, { "x-foo": "bar" }, ["one", "two"]];
  const env = MockRequest.envFor("/printed");
  let status = 0;
  await expect(async () => {
    [status] = await new Printout(app).call(env);
  }).toOutput(
    /Environment\n.*"PATH_INFO"=>"\/printed".*Response\n.*\[200, .*"x-foo"=>"bar".*Response contents\n \*+\none\ntwo\n/s,
  );
  expect(status).toBe(200);
});
