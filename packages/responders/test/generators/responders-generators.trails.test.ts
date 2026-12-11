import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { FlashResponder, Responder } from "../../lib/index.js";
import { include } from "@blazetrails/ruby-compat/include";
import { InstallGenerator } from "../../lib/generators/responders/install-generator.js";
import { RespondersControllerGenerator } from "../../lib/generators/trails/responders-controller-generator.js";

class InstallGeneratorTest extends TestCase {}
InstallGeneratorTest.tests(InstallGenerator);
InstallGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^InstallGeneratorTest$/, InstallGeneratorTest);

class RespondersControllerGeneratorTest extends TestCase {}
RespondersControllerGeneratorTest.tests(RespondersControllerGenerator);
RespondersControllerGeneratorTest.destination(Dir.mktmpdir());
registerSpecType(/^RespondersControllerGeneratorTest$/, RespondersControllerGeneratorTest);

let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
});

afterEach(() => {
  delete (TopLevel as Record<string, unknown>).ApplicationController;
});

describe("InstallGeneratorTest", () => {
  it("creates the responder, wires the application and copies the locale", async () => {
    const root = t.destinationRoot;
    FileUtils.mkdirP(File.join(root, "config"));
    FileUtils.mkdirP(File.join(root, "app/controllers"));
    File.write(
      File.join(root, "config/application.ts"),
      "export class Application extends Trails.Application {\n}\n",
    );
    File.write(
      File.join(root, "app/controllers/application-controller.ts"),
      "export class ApplicationController extends ActionController.Base {\n}\n",
    );

    await t.runGenerator();

    await t.assertFile("lib/application-responder.ts", (content: string) => {
      expect(content).toMatch(/class ApplicationResponder extends Responder/);
      expect(content).toMatch(/include\(this, FlashResponder\)/);
      expect(content).toMatch(/this\.errorStatus = ":unprocessable_entity"/);
    });
    await t.assertFile("config/application.ts", /scaffoldController\("responders-controller"\)/);
    await t.assertFile("app/controllers/application-controller.ts", (content: string) => {
      expect(content).toMatch(/^import \{ ApplicationResponder \}/);
      expect(content).toMatch(/this\.responder = ApplicationResponder;/);
      expect(content).toMatch(/this\.respondTo\("html"\);/);
    });
    await t.assertFile("config/locales/responders.en.ts", /was successfully created/);
  });
});

describe("RespondersControllerGeneratorTest", () => {
  it("creates a controller that responds with", async () => {
    (TopLevel as Record<string, unknown>).ApplicationController = { responder: Responder };
    await t.runGenerator([
      "User",
      "name:string",
      "--no-helper",
      "--skip-template-engine",
      "--no-test-framework",
    ]);

    await t.assertFile("app/controllers/users-controller.ts", (content: string) => {
      expect(content).toMatch(/class UsersController extends ApplicationController/);
      expect(content).toMatch(/this\.respondTo\("html"\);/);
      expect(content).toMatch(/await this\.respondWith\(this\.users\);/);
      expect(content).toMatch(/permit\("name"\)/);
      expect(content).toMatch(/this\.flash\.notice = "User was successfully created\."/);
    });
  });

  it("leaves the flash to a responder that includes FlashResponder", async () => {
    class ApplicationResponder extends Responder {
      static {
        include(this, FlashResponder);
      }
    }
    (TopLevel as Record<string, unknown>).ApplicationController = {
      responder: ApplicationResponder,
    };
    await t.runGenerator(["User", "--no-helper", "--skip-template-engine", "--no-test-framework"]);

    await t.assertFile("app/controllers/users-controller.ts", (content: string) => {
      expect(content).not.toMatch(/this\.flash\.notice/);
      expect(content).toMatch(/await this\.user\.save\(\);/);
    });
  });

  it("creates an api controller that responds with json", async () => {
    (TopLevel as Record<string, unknown>).ApplicationController = { responder: Responder };
    await t.runGenerator([
      "User",
      "--api",
      "--no-helper",
      "--skip-template-engine",
      "--no-test-framework",
    ]);

    await t.assertFile("app/controllers/users-controller.ts", (content: string) => {
      expect(content).toMatch(/this\.respondTo\("json"\);/);
      expect(content).not.toMatch(/async new\(\)/);
    });
  });
});
