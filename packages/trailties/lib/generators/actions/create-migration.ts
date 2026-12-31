import "../../constants.actions-create-migration.generated.js";
import { CreateFile } from "@blazetrails/thor/actions/create-file";
import type { EmptyDirectoryBase } from "@blazetrails/thor/actions/empty-directory";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { merge } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Error } from "../base.js";

export interface CreateMigrationHost extends EmptyDirectoryBase {
  behavior?: "invoke" | "revoke";
  readonly migrationFileName: string;
  constructor: { isMigrationExists(dirname: string, fileName: string): string | undefined };
}

export type CreateMigrationConfig = {
  verbose?: boolean;
  force?: boolean;
  skip?: boolean;
  [key: string]: unknown;
};

export type MigrationRenderer = string | (() => string | Promise<string>);

export class CreateMigration extends CreateFile {
  declare base: CreateMigrationHost;
  /** @internal */
  private _existingMigration?: string | false;

  get migrationDir(): string {
    return File.dirname(this.destination);
  }

  get migrationFileName(): string {
    return this.base.migrationFileName;
  }

  override async isIdentical(): Promise<boolean> {
    return (
      (await this.isExists()) &&
      rbEqual(File.binread(this.existingMigration() as string), await this.render())
    );
  }

  override async invokeBang(): Promise<string> {
    if (rtest(this.isPretend())) return super.invokeBang();

    const invokedFile = await super.invokeBang();
    return (await File.isExistAsync(this.destination))
      ? invokedFile
      : this.relativeExistingMigration();
  }

  override async revokeBang(): Promise<string | undefined> {
    const sayDestination = (await this.isExists())
      ? this.relativeExistingMigration()
      : this.relativeDestination;
    this.sayStatus("remove", ":red", sayDestination);
    if (!(await this.isExists())) return undefined;
    if (!rtest(this.isPretend())) await FileUtils.rmRfAsync(this.existingMigration() as string);
    return this.existingMigration() as string;
  }

  relativeExistingMigration(): string {
    return this.base.relativeToOriginalDestinationRoot(this.existingMigration() as string);
  }

  existingMigration(): string | false {
    return (this._existingMigration ||=
      this.base.constructor.isMigrationExists(this.migrationDir, this.migrationFileName) ||
      (File.isExist(this.destination) && this.destination));
  }

  override async isExists(): Promise<boolean> {
    return rtest(this.existingMigration());
  }

  /** @internal */
  protected override async onConflictBehavior(block: () => unknown): Promise<unknown> {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- base.options is a HashWithIndifferentAccess, which merge dispatches on
    const options = merge(this.base.options, this.config);
    if (await this.isIdentical()) {
      return this.sayStatus("identical", ":blue", this.relativeExistingMigration());
    } else if (rtest(options["force"])) {
      this.sayStatus("remove", ":green", this.relativeExistingMigration());
      this.sayStatus("create", ":green");
      if (!rtest(this.isPretend())) {
        await FileUtils.rmRfAsync(this.existingMigration() as string);
        return await block();
      }
      return null;
    } else if (rtest(options["skip"])) {
      return this.sayStatus("skip", ":yellow");
    } else {
      this.sayStatus("conflict", ":red");
      throw new Error(
        `Another migration is already named ${this.migrationFileName}: ` +
          `${this.existingMigration()}. Use --force to replace this migration ` +
          "or --skip to ignore conflicted file.",
      );
    }
  }

  /** @internal */
  protected override sayStatus(
    status: string,
    color: unknown,
    message: string = this.relativeDestination,
  ): ReturnType<typeof this.base.shell.sayStatus> {
    if (rtest(this.config["verbose"])) {
      return this.base.shell.sayStatus(status, message, color);
    }
    return null;
  }
}
