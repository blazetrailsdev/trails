import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { File } from "@blazetrails/ruby-compat/file";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { WebauthnIdGenerator } from "../../../../lib/generators/devise/webauthn/webauthn-id/webauthn-id-generator.js";

class WebauthnIdGeneratorTest extends TestCase {}
WebauthnIdGeneratorTest.tests(WebauthnIdGenerator);
const destinationRoot = Dir.mktmpdir();
WebauthnIdGeneratorTest.destination(destinationRoot);
registerSpecType(/^Devise::Webauthn::WebauthnIdGenerator$/, WebauthnIdGeneratorTest);

describe("Devise::Webauthn::WebauthnIdGenerator", () => {
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
    File.write(File.join(destinationRoot, "tsconfig.json"), "{}");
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

    it("invokes the active_record:migration generator with correct arguments", () => {
      expect(invoked).toHaveBeenCalledWith("active-record:migration", [
        "add_webauthn_id_to_users",
        "webauthn_id:string:uniq",
      ]);
    });
  });

  describe("when using a custom resource name", () => {
    let invoked: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      invoked = await invoke(["--resource-name=admin"]);
    });

    it("invokes the active_record:migration generator with correct arguments", () => {
      expect(invoked).toHaveBeenCalledWith("active-record:migration", [
        "add_webauthn_id_to_admins",
        "webauthn_id:string:uniq",
      ]);
    });
  });
});
