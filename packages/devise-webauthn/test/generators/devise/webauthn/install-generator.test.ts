import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../../../../lib/generators/devise/webauthn/install/install-generator.js";

class InstallGeneratorTest extends TestCase {}
InstallGeneratorTest.tests(InstallGenerator);
const destinationRoot = Dir.mktmpdir();
InstallGeneratorTest.destination(destinationRoot);
registerSpecType(/^Devise::Webauthn::InstallGenerator$/, InstallGeneratorTest);

describe("Devise::Webauthn::InstallGenerator", () => {
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
    File.write(File.join(destinationRoot, "tsconfig.json"), "{}");
    FileUtils.mkdirP(File.join(destinationRoot, "config"));
  });

  type Generator = { invoke(...args: unknown[]): unknown; invokeAll(): Promise<unknown> };

  async function invoke(args: string[] = []): Promise<ReturnType<typeof vi.fn>> {
    const generator = t.generator([], args) as unknown as Generator;
    const stub = vi.fn();
    generator.invoke = stub;
    await capture("stdout", () => generator.invokeAll());
    return stub;
  }

  describe("when using default resource name", () => {
    let invoked: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      invoked = await invoke();
    });

    it("creates a weabauthn initializer", async () => {
      await t.assertFile("config/initializers/webauthn.ts");
    });

    it("invokes the webauthn credential model generator", () => {
      expect(invoked).toHaveBeenCalledWith("devise:webauthn:webauthn-credential-model", [], {
        resourceName: "user",
      });
    });

    it("invokes the webauthn_id column generator", () => {
      expect(invoked).toHaveBeenCalledWith("devise:webauthn:webauthn-id", [], {
        resourceName: "user",
      });
    });

    it("invokes the javascript configuration generator", () => {
      expect(invoked).toHaveBeenCalledWith("devise:webauthn:javascript-configuration");
    });
  });

  describe("when using a custom resource name", () => {
    let invoked: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      invoked = await invoke(["--resource-name=admin"]);
    });

    it("invokes the webauthn credential model generator with the custom resource name", () => {
      expect(invoked).toHaveBeenCalledWith("devise:webauthn:webauthn-credential-model", [], {
        resourceName: "admin",
      });
    });

    it("invokes the webauthn_id column generator with the custom resource name", () => {
      expect(invoked).toHaveBeenCalledWith("devise:webauthn:webauthn-id", [], {
        resourceName: "admin",
      });
    });
  });
});
