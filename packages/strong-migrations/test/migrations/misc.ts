import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { AddReferenceNoIndex } from "./add-reference.js";
import { TestMigration } from "../support/active-record.js";

export class ExecuteArbitrarySQL extends TestMigration {
  async change(): Promise<void> {
    await this.execute("SELECT 1");
  }
}

export class RenameColumn extends TestMigration {
  async change(): Promise<void> {
    await this.renameColumn("users", "properties", "bad_name");
  }
}

export class RenameTable extends TestMigration {
  async change(): Promise<void> {
    await this.renameTable("users", "bad_name");
  }
}

export class RenameSchema extends TestMigration {
  async change(): Promise<void> {
    await this.renameSchema("public", "bad_name");
  }
}

export class RenameEnumValue extends TestMigration {
  async up(): Promise<void> {
    await this.createEnum("task_status", ["new", "done"]);
    await this.renameEnumValue("task_status", { from: "done", to: "completed" });
  }

  async down(): Promise<void> {
    await this.dropEnum("task_status");
  }
}

export class CreateTableForce extends TestMigration {
  async change(): Promise<void> {
    await this.createTable("admins", { force: "cascade" }, (t) => {
      t.string("name");
    });
  }
}

export class CreateJoinTable extends TestMigration {
  async change(): Promise<void> {
    await this.createJoinTable("users", "cities");
  }
}

export class CreateJoinTableForce extends TestMigration {
  async change(): Promise<void> {
    await this.createJoinTable("users", "cities", { force: "cascade" });
  }
}

export class RevertAddReference extends TestMigration {
  async change(): Promise<void> {
    await this.revert(AddReferenceNoIndex);
  }
}

export class RevertAddReferenceSafetyAssured extends TestMigration {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.revert(AddReferenceNoIndex);
    });
  }
}

export class RevertAddReferenceInline extends TestMigration {
  async change(): Promise<void> {
    await this.revert(
      rbBlock(async () => {
        await this.addReference("users", "country", { index: false });
      }),
    );
  }
}

export class RevertCreateTableForce extends TestMigration {
  async change(): Promise<void> {
    await this.revert(CreateTableForce);
  }
}

export class RevertCreateTableForceInline extends TestMigration {
  async change(): Promise<void> {
    await this.revert(
      rbBlock(async () => {
        await this.createTable("admins", { force: "cascade" }, (t) => {
          t.string("name");
        });
      }),
    );
  }
}

export class Custom extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "forbidden", "string");
  }
}
