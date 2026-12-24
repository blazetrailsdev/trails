import { MigrationContext } from "@blazetrails/activerecord";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";

export class PaperTrailSpecMigrator {
  private readonly _migrationsPath: string;

  constructor() {
    this._migrationsPath = this.dummyAppMigrationsDir();
  }

  async migrate(migrationsPath = this._migrationsPath): Promise<void> {
    await new MigrationContext(migrationsPath).migrate();
  }

  async generateAndMigrate(generator: string, generatorInvokeArgs: string[]): Promise<void> {
    const destinationRoot = PaperTrailSpecMigrator.mktmpdir();
    try {
      await this.generate(generator, generatorInvokeArgs, destinationRoot);
      await this.migrate(File.join(destinationRoot, "db/migrate"));
    } finally {
      FileUtils.rmRf(destinationRoot);
    }
  }

  static mktmpdir(): string {
    const parent = File.expandPath("../../tmp", import.meta.dirname);
    FileUtils.mkdirP(parent);
    const directory = Dir.mktmpdir("generated", parent);
    File.write(File.join(directory, "tsconfig.json"), "{}");
    return directory;
  }

  private dummyAppMigrationsDir(): string {
    return File.expandPath("../dummy-app/db/migrate", import.meta.dirname);
  }

  private async generate(
    generator: string,
    generatorInvokeArgs: string[],
    destinationRoot: string,
  ): Promise<void> {
    const { default: buildTemplates } = await import("./build-templates.js");
    await buildTemplates();
    const { Trails } = await import("@blazetrails/trailties");
    await import("@blazetrails/trailties/generators");
    await Trails.application!.loadGenerators();
    await Trails.Generators!.invoke(generator, generatorInvokeArgs, { destinationRoot });
  }
}
