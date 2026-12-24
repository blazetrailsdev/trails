import "../../constants.strong-migrations-install-generator.generated.js";
import { Base as ActiveRecordBase } from "@blazetrails/activerecord";
import { File } from "@blazetrails/ruby-compat/file";
import { Time } from "@blazetrails/date";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class InstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", {
      value: "StrongMigrations::Generators::InstallGenerator",
    });
    this.sourceRoot(File.join(__dir__, "templates"));
    this.methodAdded("createInitializer");
    this.methodAdded("addTrailsImport");
  }

  async createInitializer(): Promise<void> {
    await this.template("initializer.ts", "config/initializers/strong-migrations.ts");
  }

  /** @noRailsEquivalent PERMANENT */
  async addTrailsImport(): Promise<void> {
    const application = `config/application${this.ext()}`;
    const statement = 'import "@blazetrails/strong-migrations/trailtie.js";\n';
    const flag = /^import \{[^}]*\} from "@blazetrails\/trailties";\n/m;
    const path = File.expandPath(application, this.destinationRoot);
    const content = (await File.isExistAsync(path)) ? await File.readAsync(path) : "";
    if (flag.test(content) || content.includes(statement)) {
      await this.injectIntoFile(application, statement, { after: flag });
    } else {
      this.say(`Add this line to ${application}:\n\n  ${statement}`, "yellow");
    }
  }

  startAfter(): string {
    return Time.now().utc().strftime("%Y%m%d%H%M%S");
  }

  pgbouncerMessage(): string | null {
    if (this.isPostgresql()) {
      return "\n// If you use PgBouncer in transaction mode, delete these lines and set timeouts on the database user";
    }
    return null;
  }

  targetVersion(): string {
    if (/mysql|trilogy/.test(this.adapter())) {
      return "9.7";
    } else {
      return "19";
    }
  }

  adapter(): string {
    return String(ActiveRecordBase.connectionDbConfig().adapter);
  }

  isPostgresql(): boolean {
    return /postg/.test(this.adapter());
  }
}
