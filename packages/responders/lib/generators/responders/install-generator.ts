import "../../constants.responders-install-generator.generated.js";
import { Base } from "@blazetrails/trailties/generators";
import { File } from "@blazetrails/ruby-compat/file";
import type * as ThorActions from "@blazetrails/thor/actions";

type ThorFileHost = {
  createFile: OmitThisParameter<typeof ThorActions.Actions.createFile>;
  injectIntoClass: OmitThisParameter<typeof ThorActions.Actions.injectIntoClass>;
  prependFile: OmitThisParameter<typeof ThorActions.Actions.prependFile>;
  copyFile: OmitThisParameter<typeof ThorActions.Actions.copyFile>;
};

export class InstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Responders::Generators::InstallGenerator" });
    this.sourceRoot(File.expandPath("..", import.meta.filename));
    this.methodAdded("createResponderFile");
    this.methodAdded("updateApplication");
    this.methodAdded("updateApplicationController");
    this.methodAdded("copyLocale");
  }

  /** @missingRailsArgs create_file — PERMANENT */
  async createResponderFile(): Promise<void> {
    await (this as unknown as ThorFileHost).createFile(
      "lib/application-responder.ts",
      `import { FlashResponder, HttpCacheResponder, Responder } from "@blazetrails/responders";
import { include } from "@blazetrails/ruby-compat/include";

export class ApplicationResponder extends Responder {
  static {
    include(this, FlashResponder);
    include(this, HttpCacheResponder);

    // Redirects resources to the collection path (index action) instead
    // of the resource path (show action) for POST/PUT/DELETE requests.
    // include(this, CollectionResponder);

    // Configure default status codes for responding to errors and redirects.
    this.errorStatus = ":unprocessable_entity";
    this.redirectStatus = ":see_other";
  }
}
`,
    );
  }

  /** @missingRailsArgs inject_into_class — PERMANENT */
  async updateApplication(): Promise<void> {
    await (this as unknown as ThorFileHost).injectIntoClass(
      "config/application.ts",
      "Application",
      `  static {
    // Use the responders controller from the responders gem
    this.config.appGenerators().scaffoldController("responders-controller");
  }

`,
    );
  }

  /**
   * @missingRailsArgs prepend_file — PERMANENT
   * @missingRailsArgs inject_into_class — PERMANENT
   */
  async updateApplicationController(): Promise<void> {
    await (this as unknown as ThorFileHost).prependFile(
      "app/controllers/application-controller.ts",
      `import { ApplicationResponder } from "../../lib/application-responder.ts";\n\n`,
    );
    await (this as unknown as ThorFileHost).injectIntoClass(
      "app/controllers/application-controller.ts",
      "ApplicationController",
      `  static {
    this.responder = ApplicationResponder;
    this.respondTo("html");
  }

`,
    );
  }

  /** @missingRailsArgs copy_file — PERMANENT */
  async copyLocale(): Promise<void> {
    await (this as unknown as ThorFileHost).copyFile(
      "../../responders/locales/en.ts",
      "config/locales/responders.en.ts",
    );
  }
}

await InstallGenerator.desc(
  "Creates an initializer with default responder configuration and copy locale file",
);
