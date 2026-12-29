import { assertMatch } from "@blazetrails/activesupport/testing/assertions";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir, File, Gem } from "@blazetrails/ruby-compat";
import { RELEASE } from "@blazetrails/rack";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { beforeEach, describe, expect, it } from "vitest";
import "./test-helper.js";
import { ScaffoldControllerGenerator } from "@blazetrails/trailties/generators";
import "../lib/generators/trails/scaffold-controller-generator.js";

class ScaffoldControllerGeneratorTest extends TestCase {}
ScaffoldControllerGeneratorTest.tests(ScaffoldControllerGenerator);
ScaffoldControllerGeneratorTest.arguments([
  "Post",
  "title",
  "body:text",
  "images:attachments",
  "--skip-routes",
]);
ScaffoldControllerGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^ScaffoldControllerGeneratorTest$/, ScaffoldControllerGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
});

describe("ScaffoldControllerGeneratorTest", () => {
  it("controller content", async () => {
    await t.runGenerator();

    await t.assertFile("app/controllers/posts-controller.ts", async (content) => {
      await t.assertInstanceMethod("index", content, (m) => {
        assertMatch(/this\.posts = await Post\.all\(\)/, m);
      });

      await t.assertInstanceMethod("show", content, (m) => {
        expect(m.trim() === "").toBeTruthy();
      });

      await t.assertInstanceMethod("new", content, (m) => {
        assertMatch(/this\.post = new Post\(\)/, m);
      });

      await t.assertInstanceMethod("edit", content, (m) => {
        expect(m.trim() === "").toBeTruthy();
      });

      await t.assertInstanceMethod("create", content, (m) => {
        assertMatch(
          /this\.post = new Post\(\);\n\s*await this\.post\.setAttributes\(this\._postParams\(\)\)/,
          m,
        );
        assertMatch(/this\.post\.save\(\)/, m);
        assertMatch(
          /format\.html\(\(\) => this\.redirectTo\(this\.post, \{ notice: "Post was successfully created\." \}\)\)/,
          m,
        );
        assertMatch(
          /format\.json\(\(\) => this\.render\("show", \{ status: ":created", location: this\.post \}\)\)/,
          m,
        );
        if (new Gem.Version(RELEASE).compare(new Gem.Version("3.1"))! < 0) {
          assertMatch(
            /format\.html\(\(\) => this\.render\("new", \{ status: ":unprocessable_entity" \}\)\)/,
            m,
          );
          assertMatch(
            /format\.json\(\(\) => this\.render\(\{ json: this\.post\.errors, status: ":unprocessable_entity" \}\)\)/,
            m,
          );
        } else {
          assertMatch(
            /format\.html\(\(\) => this\.render\("new", \{ status: ":unprocessable_content" \}\)\)/,
            m,
          );
          assertMatch(
            /format\.json\(\(\) => this\.render\(\{ json: this\.post\.errors, status: ":unprocessable_content" \}\)\)/,
            m,
          );
        }
      });

      await t.assertInstanceMethod("update", content, (m) => {
        assertMatch(
          /format\.html\(\(\) => this\.redirectTo\(this\.post, \{ notice: "Post was successfully updated\.", status: ":see_other" \}\)\)/,
          m,
        );
        assertMatch(
          /format\.json\(\(\) => this\.render\("show", \{ status: ":ok", location: this\.post \}\)\)/,
          m,
        );
        if (new Gem.Version(RELEASE).compare(new Gem.Version("3.1"))! < 0) {
          assertMatch(
            /format\.html\(\(\) => this\.render\("edit", \{ status: ":unprocessable_entity" \}\)\)/,
            m,
          );
          assertMatch(
            /format\.json\(\(\) => this\.render\(\{ json: this\.post.errors, status: ":unprocessable_entity" \}\)\)/,
            m,
          );
        } else {
          assertMatch(
            /format\.html\(\(\) => this\.render\("edit", \{ status: ":unprocessable_content" \}\)\)/,
            m,
          );
          assertMatch(
            /format\.json\(\(\) => this\.render\(\{ json: this\.post.errors, status: ":unprocessable_content" \}\)\)/,
            m,
          );
        }
      });

      await t.assertInstanceMethod("destroy", content, (m) => {
        assertMatch(/this\.post\.destroy/, m);
        assertMatch(
          /format\.html\(\(\) => this\.redirectTo\(this\.postsPath\(\), \{ notice: "Post was successfully destroyed\.", status: ":see_other" \}\)\)/,
          m,
        );
        assertMatch(/format\.json\(\(\) => this\.head\(":no_content"\)\)/, m);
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

  it("controller with namespace", async () => {
    await t.runGenerator(["Admin::Post", "--model-name=Post", "--skip-routes"]);
    await t.assertFile("app/controllers/admin/posts-controller.ts", async (content) => {
      await t.assertInstanceMethod("create", content, (m) => {
        assertMatch(
          /format\.html\(\(\) => this\.redirectTo\(\["admin", this\.post\], \{ notice: "Post was successfully created\." \}\)\)/,
          m,
        );
      });

      await t.assertInstanceMethod("update", content, (m) => {
        assertMatch(
          /format\.html\(\(\) => this\.redirectTo\(\["admin", this\.post\], \{ notice: "Post was successfully updated\.", status: ":see_other" \}\)\)/,
          m,
        );
      });

      await t.assertInstanceMethod("destroy", content, (m) => {
        assertMatch(
          /format\.html\(\(\) => this\.redirectTo\(this\.adminPostsPath\(\), \{ notice: "Post was successfully destroyed\.", status: ":see_other" \}\)\)/,
          m,
        );
      });
    });
  });

  it("don't use require and permit if there are no attributes", async () => {
    await t.runGenerator(["Post", "--skip-routes"]);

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
