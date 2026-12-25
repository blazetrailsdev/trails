import { Lint, MockRequest } from "@blazetrails/rack";
import { describe, expect, it } from "vitest";
import { ExpectationCascade } from "../lib/contrib/expectation-cascade.js";
import { toA } from "./support/to-a.js";

describe("Rack::ExpectationCascade", () => {
  function expectationCascade(block?: (cascade: ExpectationCascade) => void): Lint {
    return new Lint(new ExpectationCascade(block));
  }

  it("with no apps returns a 404 if no expectation header was set", async () => {
    const app = expectationCascade();
    const env = MockRequest.envFor();
    const response = await app.call(env);
    expect(response[0]).toBe(404);
    expect(env["Expect"]).toBeUndefined();
  });

  it("with no apps returns a 417 if expectation header was set", async () => {
    const app = expectationCascade();
    const env = MockRequest.envFor("", { HTTP_EXPECT: "100-continue" });
    const response = await app.call(env);
    expect(response[0]).toBe(417);
    expect(env["HTTP_EXPECT"]).toBe("100-continue");
  });

  it("returns first successful response", async () => {
    const app = expectationCascade((cascade) => {
      cascade.append(async (_env) => [417, { "content-type": "text/plain" }, []]);
      cascade.append(async (_env) => [200, { "content-type": "text/plain" }, ["OK"]]);
    });
    const env = MockRequest.envFor();
    const response = await app.call(env);
    expect(response[0]).toBe(200);
    expect(await toA(response[2])).toEqual(["OK"]);
  });

  it("expectation is set if it has not been already", async () => {
    const app = expectationCascade((cascade) => {
      cascade.append(async (env) => [
        200,
        { "content-type": "text/plain" },
        [`Expect: ${env["HTTP_EXPECT"]}`],
      ]);
    });
    const env = MockRequest.envFor();
    const response = await app.call(env);
    expect(response[0]).toBe(200);
    expect(await toA(response[2])).toEqual(["Expect: 100-continue"]);
  });

  it("returns a 404 if no apps where matched and no expectation header was set", async () => {
    const app = expectationCascade((cascade) => {
      cascade.append(async (_env) => [417, { "content-type": "text/plain" }, []]);
    });
    const env = MockRequest.envFor();
    const response = await app.call(env);
    expect(response[0]).toBe(404);
    expect(await toA(response[2])).toEqual([]);
  });

  it("returns a 417 if no apps where matched and a expectation header was set", async () => {
    const app = expectationCascade((cascade) => {
      cascade.append(async (_env) => [417, { "content-type": "text/plain" }, []]);
    });
    const env = MockRequest.envFor("", { HTTP_EXPECT: "100-continue" });
    const response = await app.call(env);
    expect(response[0]).toBe(417);
    expect(await toA(response[2])).toEqual([]);
  });

  it("nests expectation cascades", async () => {
    const app = expectationCascade((c1) => {
      c1.append(
        expectationCascade((c2) => {
          c2.append(async (_env) => [417, { "content-type": "text/plain" }, []]);
        }) as never,
      );
      c1.append(
        expectationCascade((c2) => {
          c2.append(async (_env) => [200, { "content-type": "text/plain" }, ["OK"]]);
        }) as never,
      );
    });
    const env = MockRequest.envFor();
    const response = await app.call(env);
    expect(response[0]).toBe(200);
    expect(await toA(response[2])).toEqual(["OK"]);
  });
});
