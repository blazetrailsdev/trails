import { assertMatch, assertNoMatch } from "@blazetrails/activesupport/testing/assertions";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir, File } from "@blazetrails/ruby-compat";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { beforeEach, describe, it } from "vitest";
import "./test-helper.js";
import { JbuilderGenerator } from "../lib/generators/trails/jbuilder-generator.js";

class JbuilderGeneratorTest extends TestCase {}
JbuilderGeneratorTest.tests(JbuilderGenerator);
JbuilderGeneratorTest.arguments(["Post", "title", "body:text", "password:digest"]);
JbuilderGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^JbuilderGeneratorTest$/, JbuilderGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
});

describe("JbuilderGeneratorTest", () => {
  it("views are generated", async () => {
    await t.runGenerator();

    for (const view of ["index", "show"]) {
      await t.assertFile(`app/views/posts/${view}.json.jbuilder`);
    }
    await t.assertFile("app/views/posts/_post.json.jbuilder");
  });

  it("index content", async () => {
    await t.runGenerator();

    await t.assertFile("app/views/posts/index.json.jbuilder", (content) => {
      assertMatch(
        /json\.arrayBang\(this\.posts, \{ partial: "posts\/post", as: "post" \}\)/,
        content,
      );
    });

    await t.assertFile("app/views/posts/show.json.jbuilder", (content) => {
      assertMatch(/json\.partialBang\("posts\/post", \{ post: this\.post \}\)/, content);
    });

    await t.assertFile("app/views/posts/_post.json.jbuilder", (content) => {
      assertMatch(/json\.extractBang\(post, "id", "title", "body"/, content);
      assertMatch(/"created_at", "updated_at"/, content);
      assertMatch(/json\.url\(this\.postUrl\(post, \{ format: "json" \}\)\)/, content);
    });
  });

  it("timestamps are not generated in partial with --no-timestamps", async () => {
    await t.runGenerator(["Post", "title", "body:text", "--no-timestamps"]);

    await t.assertFile("app/views/posts/_post.json.jbuilder", (content) => {
      assertMatch(/json\.extractBang\(post, "id", "title", "body"\);$/m, content);
      assertNoMatch(/"created_at", "updated_at"/, content);
    });
  });

  it("namespaced views are generated correctly for index", async () => {
    await t.runGenerator(["Admin::Post", "--model-name=Post"]);

    await t.assertFile("app/views/admin/posts/index.json.jbuilder", (content) => {
      assertMatch(
        /json\.arrayBang\(this\.posts, \{ partial: "admin\/posts\/post", as: "post" \}\)/,
        content,
      );
    });

    await t.assertFile("app/views/admin/posts/show.json.jbuilder", (content) => {
      assertMatch(/json\.partialBang\("admin\/posts\/post", \{ post: this\.post \}\)/, content);
    });
  });

  it("handles virtual attributes", async () => {
    await t.runGenerator([
      "Message",
      "content:rich_text",
      "video:attachment",
      "photos:attachments",
    ]);

    await t.assertFile("app/views/messages/_message.json.jbuilder", (content) => {
      assertMatch(/json\.content\(message\.content\.toString\(\)\)/, content);
      assertMatch(/json\.video\(this\.urlFor\(message\.video\)\)/, content);
      assertMatch(
        /json\.photos\(async \(\) => \{\n {2}await json\.arrayBang\(message\.photos, async \(photo\) => \{\n {4}await json\.id\(photo\.id\);\n {4}await json\.url\(this\.urlFor\(photo\)\);\n {2}\}\);\n\}\);/,
        content,
      );
    });
  });
});
