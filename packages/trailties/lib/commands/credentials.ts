import "../constants.credentials.generated.js";
import { isPresent, presence } from "@blazetrails/activesupport";
import { InvalidContentError, type EncryptedConfiguration } from "@blazetrails/activesupport";
import { MissingKeyError } from "@blazetrails/activesupport/encrypted-file";
import { InvalidMessage } from "@blazetrails/activesupport/message-encryptor";
import { File } from "@blazetrails/ruby-compat/file";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { toS } from "@blazetrails/ruby-compat/object";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { ThorClass } from "@blazetrails/thor";
import type { ThorOptions } from "@blazetrails/thor/core-ext/hash-with-indifferent-access";
import { environment } from "../command.js";
import { Base } from "../command/base.js";
import { EnvironmentArgument } from "../command/environment-argument.js";
import { Editor } from "../command/helpers/editor.js";
import { CredentialsGenerator } from "../generators/trails/credentials/credentials-generator.js";
import { EncryptionKeyFileGenerator } from "../generators/trails/encryption-key-file/encryption-key-file-generator.js";
import { Trails } from "../trails.js";
import type { Configuration } from "../application/configuration.js";
import { Diffing } from "./credentials/credentials-command/diffing.js";

interface CredentialsOptions {
  environment?: string;
  enroll?: boolean;
  disenroll?: boolean;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export interface CredentialsCommand
  extends Included<typeof Editor>, Included<typeof EnvironmentArgument>, Included<typeof Diffing> {
  /** @internal */
  _environment?: string;
  /** @internal */
  _environmentSpecified?: boolean;
  /** @internal */
  _availableEnvironments?: string[];
  /** @internal */
  _gitattributes?: Pathname;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class CredentialsCommand extends Base {
  declare options: ThorOptions<Record<string, unknown> & CredentialsOptions>;

  /** @internal */
  private _contentPath: string | null | undefined;
  /** @internal */
  private _keyPath: string | undefined;
  /** @internal */
  private _credentials: EncryptedConfiguration | undefined;

  static {
    const klass = this as unknown as ThorClass;
    include(this, Editor);
    include(this, EnvironmentArgument);
    include(this, Diffing);

    klass.desc("edit", "Open the decrypted credentials in `$VISUAL` or `$EDITOR` for editing");
    klass.methodAdded("edit");

    klass.desc("show", "Show the decrypted credentials");
    klass.methodAdded("show");

    klass.desc("diff", "Enroll/disenroll in decrypted diffs of credentials using git");
    klass.option("enroll", {
      type: "boolean",
      default: false,
      desc: "Enroll project in credentials file diffing with `git diff`",
    });
    klass.option("disenroll", {
      type: "boolean",
      default: false,
      desc: "Disenroll project from credentials file diffing",
    });
    klass.methodAdded("diff");

    klass.desc("fetch PATH", "Fetch a value in the decrypted credentials");
    klass.methodAdded("fetch");
  }

  /** @inlinedFrom Rails::Command::EnvironmentArgument#initialize rails/v8.1.4.1/railties/lib/rails/command/environment_argument.rb:15-25 */
  constructor(...args: ConstructorParameters<typeof Base>) {
    super(...args);

    this._environmentSpecified = isPresent(this.options.environment);

    if (!this._environmentSpecified) {
      this.options = this.options.merge({ environment: environment() });
    } else if (!this.availableEnvironments().includes(this.options.environment!)) {
      this.options = this.options.merge({
        environment: this.expandEnvironmentName(this.options.environment!),
      });
    }
  }

  async edit(): Promise<void> {
    await this.loadEnvironmentConfigBang();
    await this.loadGenerators();

    if (this.isEnvironmentSpecified()) {
      if (!this.config().isOverridden(":contentPath"))
        this._contentPath = `config/credentials/${this.environment()}.yml.enc`;
      if (!this.config().isOverridden(":keyPath"))
        this._keyPath = `config/credentials/${this.environment()}.key`;
    }

    await this.ensureEncryptionKeyHasBeenAdded();
    await this.ensureCredentialsHaveBeenAdded();
    await this.ensureDiffingDriverIsConfigured();

    await this.changeCredentialsInSystemEditor();
  }

  async show(): Promise<void> {
    await this.loadEnvironmentConfigBang();

    const credentials = await this.credentials();
    this.say(presence(await credentials.read()) ?? (await this.missingCredentialsBang()));
  }

  async diff(contentPath: string | null = null): Promise<void> {
    try {
      this._contentPath = contentPath;
      if (contentPath != null) {
        this.setEnvironment(this.extractEnvironmentFromPath(contentPath));
        await this.loadEnvironmentConfigBang();

        const credentials = await this.credentials();
        this.say(
          presence(await credentials.read()) ?? (await File.readAsync(credentials.contentPath)),
        );
      } else {
        if (this.options.disenroll) await this.disenrollProjectFromCredentialsDiffing();
        if (this.options.enroll) await this.enrollProjectInCredentialsDiffing();
      }
    } catch (e) {
      if (!(e instanceof InvalidMessage)) throw e;
      this.say(await File.readAsync((await this.credentials()).contentPath));
    }
  }
  async fetch(path: string): Promise<void> {
    await this.loadEnvironmentConfigBang();

    const yaml = await (await this.credentials()).read();
    if (yaml != null) {
      try {
        let value = YAML.load(yaml);
        value = stringSplit(path, ".").reduce((doc, key) => fetch(doc as never, key), value);
        this.say(toS(value));
      } catch (e) {
        if (!(e instanceof KeyError || e instanceof NoMethodError)) throw e;
        this.sayError(`Invalid or missing credential path: ${path}`);
        exit(1);
      }
    } else {
      await this.missingCredentialsBang();
    }
  }

  /** @internal */
  private config(): Configuration["credentials"] {
    return Trails.application!.config.credentials;
  }

  /** @internal */
  private contentPath(): string {
    return (this._contentPath ??= this.relativePath(this.config().contentPath));
  }

  /** @internal */
  private keyPath(): string {
    return (this._keyPath ??= this.relativePath(this.config().keyPath));
  }

  /** @internal */
  private async credentials(): Promise<EncryptedConfiguration> {
    return (this._credentials ??= await Trails.application!.encrypted(this.contentPath(), {
      keyPath: this.keyPath(),
    }));
  }

  /** @internal */
  private async ensureEncryptionKeyHasBeenAdded(): Promise<void> {
    if (await (await this.credentials()).isKey()) return;

    const encryptionKeyFileGenerator = new EncryptionKeyFileGenerator();
    await encryptionKeyFileGenerator.addKeyFile(this.keyPath());
    await encryptionKeyFileGenerator.ignoreKeyFile(this.keyPath());
  }

  /** @internal */
  private async ensureCredentialsHaveBeenAdded(): Promise<void> {
    await new CredentialsGenerator([this.contentPath(), this.keyPath()], {
      skipSecretKeyBase:
        this.isEnvironmentSpecified() && ["development", "test"].includes(this.environment()),
      quiet: true,
    }).invokeAll();
  }

  /** @internal */
  private async changeCredentialsInSystemEditor(): Promise<void> {
    try {
      await this.usingSystemEditor(async () => {
        this.say(`Editing ${this.contentPath()}...`);
        await (
          await this.credentials()
        ).change(async (tmpPath) => {
          await this.systemEditor(tmpPath);
        });
        this.say("File encrypted and saved.");
        await this.warnIfCredentialsAreInvalid();
      });
    } catch (error) {
      if (error instanceof MissingKeyError) {
        this.say(error.message);
      } else if (error instanceof InvalidMessage) {
        this.say(`Couldn't decrypt ${this.contentPath()}. Perhaps you passed the wrong key?`);
      } else {
        throw error;
      }
    }
  }

  /** @internal */
  private async warnIfCredentialsAreInvalid(): Promise<void> {
    try {
      await (await this.credentials()).validateBang();
    } catch (error) {
      if (!(error instanceof InvalidContentError)) throw error;
      this.say(`WARNING: ${error.message}`, "red");
      this.say("");
      this.say(
        `Your application will not be able to load '${this.contentPath()}' until the error has been fixed.`,
        "red",
      );
    }
  }

  /** @internal */
  private async missingCredentialsBang(): Promise<never> {
    if (!(await (await this.credentials()).isKey())) {
      this.sayError(
        `Missing '${this.keyPath()}' to decrypt credentials. See \`${this.executable("help")}\`.`,
      );
    } else {
      this.sayError(
        `File '${this.contentPath()}' does not exist. Use \`${this.executable("edit")}\` to change that.`,
      );
    }
    return exit(1);
  }

  /** @internal */
  private relativePath(path: string | Pathname): string {
    return Trails.root()!.join(path).relativePathFrom(Trails.root()!).toString();
  }

  /** @internal */
  private extractEnvironmentFromPath(path: string): string | null | undefined {
    return (
      this.availableEnvironments().find((env) => path.endsWith(`${env}.yml.enc`)) ||
      this.extractCustomEnvironment(path)
    );
  }

  /** @internal */
  private extractCustomEnvironment(path: string): string | null | undefined {
    return /config\/credentials\/(.+)\.yml\.enc/.exec(path)?.[1];
  }
}
