import "../../constants.active-record-devise-invitable-install-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";
import { Base } from "@blazetrails/trailties/generators/active-record";

const __dir__ = import.meta.dirname;

export class DeviseInvitableInstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", {
      value: "ActiveRecord::Generators::DeviseInvitableInstallGenerator",
    });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.argument("name", { type: "string", default: "devise_invitation" });
    this.methodAdded("copyDeviseInvitationsMigration");
  }

  async copyDeviseInvitationsMigration(): Promise<void> {
    await this.migrationTemplate(
      "create_devise_invitations.ts",
      `db/migrate/create_devise_invitations${this.ext()}`,
      { migrationVersion: this.migrationVersion() },
    );
  }

  migrationVersion(): string | null {
    if (Trails.RAILS_VERSION.MAJOR >= 5) {
      return `${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`;
    }
    return null;
  }
}
