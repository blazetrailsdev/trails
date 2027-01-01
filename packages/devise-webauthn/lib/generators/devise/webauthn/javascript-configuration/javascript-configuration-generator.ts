import "../../../../constants.devise-webauthn-javascript-configuration-javascript-configuration-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const ENTRYPOINT = "app/javascript/entrypoints/application";
const IMPORT = `import "@blazetrails/devise-webauthn/webauthn.js"\n`;

export class JavascriptConfigurationGenerator extends Base {
  static {
    Object.defineProperty(this, "name", {
      value: "Devise::Webauthn::JavascriptConfigurationGenerator",
    });
    this.hideBang();
    this.methodAdded("configureJavascript");
  }

  /** @missingRailsArgs say — PERMANENT */
  async configureJavascript(): Promise<void> {
    if (await this.isUsingNode()) {
      await this.setupNode();
    } else {
      this.say(
        "Could not detect JavaScript setup. Please manually configure `@blazetrails/devise-webauthn/webauthn.js` loading.",
        ":red",
      );
    }
  }

  /** @internal */
  private async isUsingNode(): Promise<boolean> {
    return File.isExistAsync(File.join(this.destinationRoot, "package.json"));
  }

  /** @internal */
  private async setupNode(): Promise<void> {
    this.say("Detected JavaScript bundler setup (Bun/Node)", ":green");

    for (const ext of [".js", ".ts"]) {
      if (await File.isExistAsync(File.join(this.destinationRoot, `${ENTRYPOINT}${ext}`))) {
        await this.appendToFile(`${ENTRYPOINT}${ext}`, IMPORT);
        this.say(`Added import to ${ENTRYPOINT}${ext}`, ":green");
        return;
      }
    }

    this.say(`Could not find ${ENTRYPOINT}.js.`, ":red");
    this.say(
      `   Please add \`${IMPORT.trimEnd()}\` to the JavaScript entrypoint that your layout loads.`,
    );
  }
}

await JavascriptConfigurationGenerator.desc("Configure JavaScript loading for devise-webauthn");
