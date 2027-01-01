import { beforeEach, describe, expect, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { JavascriptConfigurationGenerator } from "../../../../lib/generators/devise/webauthn/javascript-configuration/javascript-configuration-generator.js";

class JavascriptConfigurationGeneratorTest extends TestCase {}
JavascriptConfigurationGeneratorTest.tests(JavascriptConfigurationGenerator);
const destinationRoot = Dir.mktmpdir();
JavascriptConfigurationGeneratorTest.destination(destinationRoot);
registerSpecType(
  /^Devise::Webauthn::JavascriptConfigurationGenerator$/,
  JavascriptConfigurationGeneratorTest,
);

describe("Devise::Webauthn::JavascriptConfigurationGenerator", () => {
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
  });

  const LAYOUT = "app/views/layouts/application.html.tse";
  const ENTRYPOINT = "app/javascript/entrypoints/application.js";
  const IMPORT = 'import "@blazetrails/devise-webauthn/webauthn.js"\n';

  function write(path: string, content: string): void {
    FileUtils.mkdirP(File.dirname(File.join(destinationRoot, path)));
    File.write(File.join(destinationRoot, path), content);
  }

  describe("when using importmap-rails", () => {
    describe("with application.js present", () => {
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)"
      it.skip("appends the pin to config/importmap.rb", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)"
      it.skip("appends the import to app/javascript/application.js", () => {});
    });

    describe("without application.js", () => {
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)"
      it.skip("appends the pin to config/importmap.rb", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "importmap-rails and propshaft are out of scope; JavaScript is served by Vite (`vite_rails`)"
      it.skip("does not create application.js", () => {});
    });
  });

  describe("when using Node", () => {
    beforeEach(() => {
      write("package.json", '{"name": "test-app"}');
    });

    describe("with application layout present", () => {
      const layout =
        '<head>\n    <%= await viteJavascriptTag("application") %>\n  </head>\n<body><%= yield %></body>\n';

      beforeEach(async () => {
        write(LAYOUT, layout);
        write(ENTRYPOINT, "// Application JS\n");
        await t.runGenerator();
      });

      it("injects javascript_include_tag into the layout", async () => {
        await t.assertFile(ENTRYPOINT, `// Application JS\n${IMPORT}`);
      });

      it("places the tag before </head>", async () => {
        const loaded = [LAYOUT, ENTRYPOINT].map((path) =>
          File.read(File.join(destinationRoot, path)),
        );
        expect(loaded.join("")).toMatch(
          /<%= await viteJavascriptTag\("application"\) %>\s*<\/head>[^]*^import "@blazetrails\/devise-webauthn\/webauthn\.js"$/m,
        );
      });
    });

    describe("without application layout", () => {
      it("does not create application layout", async () => {
        await t.runGenerator();

        t.assertNoFile(LAYOUT);
      });
    });
  });

  describe("when no JavaScript setup is detected", () => {
    it("does not create any files", async () => {
      await t.runGenerator();

      t.assertNoFile("config/importmap.ts");
      t.assertNoFile(ENTRYPOINT);
      t.assertNoFile(LAYOUT);
    });
  });
});
