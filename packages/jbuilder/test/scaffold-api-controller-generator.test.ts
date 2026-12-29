import { assertMatch } from "@blazetrails/activesupport/testing/assertions";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir, File, Gem } from "@blazetrails/ruby-compat";
import { RELEASE } from "@blazetrails/rack";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { beforeEach, describe, expect, it } from "vitest";
import "./test-helper.js";
import { ScaffoldControllerGenerator } from "@blazetrails/trailties/generators";
import "../lib/generators/trails/scaffold-controller-generator.js";

class ScaffoldApiControllerGeneratorTest extends TestCase {}
ScaffoldApiControllerGeneratorTest.tests(ScaffoldControllerGenerator);
ScaffoldApiControllerGeneratorTest.arguments([
  "Post",
  "title",
  "body:text",
  "images:attachments",
  "--api",
  "--skip-routes",
]);
ScaffoldApiControllerGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ScaffoldApiControllerGeneratorTest$/, ScaffoldApiControllerGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
});

describe("ScaffoldApiControllerGeneratorTest", () => {
  it("controller content", async () => {
    await t.runGenerator();

    await t.assertFile("app/controllers/posts-controller.ts", async (content) => {
      await t.assertInstanceMethod("index", content, (m) => {
        assertMatch(/this\.posts = await Post\.all\(\)/, m);
      });

      await t.assertInstanceMethod("show", content, (m) => {
        expect(m.trim() === "").toBeTruthy();
      });

      await t.assertInstanceMethod("create", content, (m) => {
        assertMatch(
          /this\.post = new Post\(\);\n\s*await this\.post\.setAttributes\(this\._postParams\(\)\)/,
          m,
        );
        assertMatch(/this\.post\.save\(\)/, m);
        assertMatch(/this\.render\("show", \{ status: ":created", location: this\.post \}\)/, m);
        if (new Gem.Version(RELEASE).compare(new Gem.Version("3.1"))! < 0) {
          assertMatch(
            /this\.render\(\{ json: this\.post\.errors, status: ":unprocessable_entity" \}\)/,
            m,
          );
        } else {
          assertMatch(
            /this\.render\(\{ json: this\.post\.errors, status: ":unprocessable_content" \}\)/,
            m,
          );
        }
      });

      await t.assertInstanceMethod("update", content, (m) => {
        assertMatch(/this\.render\("show", \{ status: ":ok", location: this\.post \}\)/, m);
        if (new Gem.Version(RELEASE).compare(new Gem.Version("3.1"))! < 0) {
          assertMatch(
            /this\.render\(\{ json: this\.post.errors, status: ":unprocessable_entity" \}\)/,
            m,
          );
        } else {
          assertMatch(
            /this\.render\(\{ json: this\.post.errors, status: ":unprocessable_content" \}\)/,
            m,
          );
        }
      });

      await t.assertInstanceMethod("destroy", content, (m) => {
        assertMatch(/this\.post\.destroy/, m);
      });

      assertMatch(/async _setPost/, content);
      assertMatch(/this\.params\.expect\("id"\)/, content);

      assertMatch(/_postParams\(\)/, content);
      assertMatch(
        /this\.params\.expect\(\{ post: \["title", "body", \{ images: \[\] \}\] \}\)/,
        content,
      );
    });
  });

  it("don't use require and permit if there are no attributes", async () => {
    await t.runGenerator(["Post", "--api", "--skip-routes"]);

    await t.assertFile("app/controllers/posts-controller.ts", (content) => {
      assertMatch(/_postParams\(\)/, content);
      assertMatch(/this\.params\.fetch\("post", \{\}\)/, content);
    });
  });

  it("handles virtual attributes", async () => {
    await t.runGenerator([
      "Message",
      "content:rich_text",
      "video:attachment",
      "photos:attachments",
      "--skip-routes",
    ]);

    await t.assertFile("app/controllers/messages-controller.ts", (content) => {
      assertMatch(
        /this\.params\.expect\(\{ message: \["content", "video", \{ photos: \[\] \}\] \}\)/,
        content,
      );
    });
  });
});
