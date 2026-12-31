import { beforeEach, describe, expect, it } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../../../../lib/generators/devise/webauthn/install/install-generator.js";
import { JavascriptConfigurationGenerator } from "../../../../lib/generators/devise/webauthn/javascript-configuration/javascript-configuration-generator.js";
import { WebauthnCredentialModelGenerator } from "../../../../lib/generators/devise/webauthn/webauthn-credential-model/webauthn-credential-model-generator.js";
import { WebauthnIdGenerator } from "../../../../lib/generators/devise/webauthn/webauthn-id/webauthn-id-generator.js";

const destinationRoot = Dir.mktmpdir();

function write(path: string, content: string): void {
  FileUtils.mkdirP(File.dirname(File.join(destinationRoot, path)));
  File.write(File.join(destinationRoot, path), content);
}

function read(path: string): string {
  return File.read(File.join(destinationRoot, path));
}

class JavascriptTest extends TestCase {}
JavascriptTest.tests(JavascriptConfigurationGenerator);
JavascriptTest.destination(destinationRoot);
registerSpecType(/^the JavaScript generator$/, JavascriptTest);

describe("the JavaScript generator", () => {
  const IMPORT = 'import "@blazetrails/devise-webauthn/webauthn.js"\n';
  let t: TestCase;

  beforeEach((context) => {
    t = context.testCase as TestCase;
    t.prepareDestination();
    write("package.json", "{}");
  });

  it.each(["js", "ts"])("adds the import to a .%s entrypoint once", async (ext) => {
    const entrypoint = `app/javascript/entrypoints/application.${ext}`;
    write(entrypoint, "");

    await t.runGenerator();
    await t.runGenerator();

    expect(read(entrypoint)).toBe(IMPORT);
  });

  it("says what to add when there is no entrypoint", async () => {
    expect(await t.runGenerator()).toContain(IMPORT.trimEnd());
  });
});

class InstallTest extends TestCase {}
InstallTest.tests(InstallGenerator);
InstallTest.destination(destinationRoot);
registerSpecType(/^the install generator$/, InstallTest);

describe("the install generator", () => {
  it("explains both challenge stores and leaves every setting commented out", async (context) => {
    const t = context.testCase as TestCase;
    t.prepareDestination();
    write("tsconfig.json", "{}");
    const generator = t.generator() as unknown as { install(): Promise<void> };

    await generator.install();

    const initializer = read("config/initializers/webauthn.ts");
    expect(initializer).toContain("WebAuthn.configure((config) => {");
    expect(initializer).toContain('// Devise.Webauthn.challengeStore = "cache";');
    expect(initializer).not.toMatch(/^\s*(?:config|Devise)\./m);
  });
});

describe("generator names", () => {
  it("are kebab-case", () => {
    expect(
      [
        InstallGenerator,
        JavascriptConfigurationGenerator,
        WebauthnCredentialModelGenerator,
        WebauthnIdGenerator,
      ].map((generator) => generator.namespace()),
    ).toEqual([
      "devise:webauthn:install",
      "devise:webauthn:javascript-configuration",
      "devise:webauthn:webauthn-credential-model",
      "devise:webauthn:webauthn-id",
    ]);
  });
});
