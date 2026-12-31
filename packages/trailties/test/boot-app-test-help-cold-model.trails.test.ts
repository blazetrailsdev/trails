import { afterAll, describe, expect, it } from "vitest";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "../lib/trails.js";

const previousEnv = env.TRAILS_ENV;
const previousUrl = env.DATABASE_URL;
setEnv("DATABASE_URL", `sqlite3:${Dir.mktmpdir("boot-app-")}/test.sqlite3`);
await import("./fixtures/boot-app/config/application.js");
await import("./fixtures/boot-app/test/test-helper.js");
const { IntegrationTest } = await import("@blazetrails/actionpack/testing");
const { Comment } = await import("./fixtures/boot-app/app/models/comment.js");

class ColdModelIntegrationTest extends IntegrationTest {}
constSet(TopLevel, "ColdModelIntegrationTest", ColdModelIntegrationTest);

describe("test_help warms the schema cache", () => {
  afterAll(() => {
    setEnv("TRAILS_ENV", previousEnv);
    setEnv("DATABASE_URL", previousUrl);
    Trails.application = null;
    Trails.appClass = null;
  });

  it("builds a model nothing has queried, outside a test case", () => {
    expect(new Comment({ body: "Hello" }).attributes).toMatchObject({ body: "Hello" });
  });

  describe("ColdModelIntegrationTest", () => {
    it("renders a form for a model nothing has queried", async ({ testCase }) => {
      const session = testCase as ColdModelIntegrationTest;
      await session.get("/comments/new");
      expect(session.response.status).toBe(200);
      expect(session.response.body).toContain('<textarea name="comment[body]"');
    });
  });
});
