import "../../constants.flipper-setup-generator.generated.js";
import type { EncryptedConfiguration } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rtest, TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { rbStrSend } from "@blazetrails/ruby-compat/string/method-table";
import type { ActionsHost } from "@blazetrails/thor/actions";
import { InjectIntoFile } from "@blazetrails/thor/actions/inject-into-file";
import { Trails } from "@blazetrails/trailties";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = decodeURIComponent(new URL(".", import.meta.url).pathname);

if (constDefined(TopLevel, "ActiveRecord::Railtie")) {
  await import("../../adapters/active-record.js");
}

type SetupOptions = { token?: string | null };

export class SetupGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Flipper::Generators::SetupGenerator" });
    this.sourcePaths().push(File.expandPath("templates", __dir__));
    this.classOption("token", {
      type: "string",
      default: null,
      aliases: "-t",
      desc: "Your personal environment token for Flipper Cloud",
    });
    this.methodAdded("generateInitializer");
    this.methodAdded("generateActiveRecord");
    this.methodAdded("configureCloudToken");
    this.methodAdded("showCloudUpgrade");
  }

  async generateInitializer(): Promise<void> {
    await this.template("initializer.ts", "config/initializers/flipper.ts");
  }

  async generateActiveRecord(): Promise<void> {
    if (constDefined(TopLevel, "Flipper::Adapters::ActiveRecord"))
      await this.invoke("flipper:active-record");
  }

  async configureCloudToken(): Promise<void> {
    if (!rtest((this.options as SetupOptions).token)) return;

    if (!(await this.configureWithDotenv())) await this.configureWithCredentials();
  }

  showCloudUpgrade(): void {
    if (
      rtest((this.options as SetupOptions).token) ||
      ENV["FLIPPER_CLOUD_TOKEN"] != null ||
      this.behavior === "revoke"
    ) {
      return;
    }

    const migrateDb = constDefined(TopLevel, "Flipper::Adapters::ActiveRecord")
      ? "  bin/trails db:migrate\n"
      : "";

    this.say(`
Flipper is installed and self-hosted: your app stores its own features.

For a hosted dashboard with audit history, environments, and teammates, try
Flipper Cloud (free plan, no token needed to start):

${migrateDb}  pnpm exec flipper cloud migrate

https://www.flippercloud.io/docs/guides/migration
`);
  }

  /** @internal */
  private async configureWithDotenv(): Promise<string | null> {
    for (const file of [".env.development", ".env.local", ".env"]) {
      if (!(await this.isExists(file))) continue;
      await this.appendToFile(
        file,
        `\nFLIPPER_CLOUD_TOKEN=${(this.options as SetupOptions).token}\n`,
      );
      return file;
    }
    return null;
  }

  /** @internal */
  private async configureWithCredentials(): Promise<void> {
    if (!(
      (await this.isExists("config/credentials.yml.enc")) &&
      (ENV["TRAILS_MASTER_KEY"] != null || (await this.isExists("config/master.key")))
    )) {
      return;
    }

    const content = `flipper:\n  cloud_token: ${(this.options as SetupOptions).token}\n`;
    const base = this as unknown as ActionsHost;
    await base.action(
      new InjectIntoEncryptedFile(base, await Trails.application!.credentials(), content, {
        after: /(?![\s\S])/,
      }),
    );
  }

  /** @internal */
  private async isExists(path: string): Promise<boolean> {
    return await File.isExistAsync(File.expandPath(path, this.destinationRoot));
  }
}

export class InjectIntoEncryptedFile extends InjectIntoFile {
  /** @internal */
  private _encryptedFile: EncryptedConfiguration;

  constructor(
    base: ConstructorParameters<typeof InjectIntoFile>[0],
    encryptedFile: EncryptedConfiguration,
    data: unknown,
    config: Record<string, unknown>,
  ) {
    super(base, encryptedFile.contentPath, data, config);
    this._encryptedFile = encryptedFile;
  }

  override async content(): Promise<string> {
    return (this._content ??= await this._encryptedFile.read());
  }

  override async replaceBang(regexp: RegExp, string: string, force: unknown): Promise<unknown> {
    if (rtest(force) || !(await this.isReplacementPresent())) {
      let success: unknown;
      [success, this._content] = rbStrSend(await this.content(), "gsubBang", regexp, string);
      if (!rtest(this.isPretend())) await this._encryptedFile.write(await this.content());
      return success;
    }
  }
}

await SetupGenerator.desc("Peform any necessary steps to install Flipper");
