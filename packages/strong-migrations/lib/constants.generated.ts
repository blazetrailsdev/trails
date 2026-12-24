import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./adapters/abstract-adapter.js";
import * as m1 from "./adapters/mariadb-adapter.js";
import * as m2 from "./adapters/mysql-adapter.js";
import * as m3 from "./adapters/postgresql-adapter.js";
import * as m4 from "./checker.js";
import * as m5 from "./checks.js";
import * as m6 from "./migration-context.js";
import * as m7 from "./migration.js";
import * as m8 from "./migrator.js";
import * as m9 from "./safe-methods.js";
import * as m10 from "./schema-dumper.js";
import * as m11 from "./strong-migrations.js";

defineConstants([
  [() => m0, "AbstractAdapter", "StrongMigrations::Adapters::AbstractAdapter"],
  [() => m1, "MariaDBAdapter", "StrongMigrations::Adapters::MariaDBAdapter"],
  [() => m2, "MySQLAdapter", "StrongMigrations::Adapters::MySQLAdapter"],
  [() => m3, "PostgreSQLAdapter", "StrongMigrations::Adapters::PostgreSQLAdapter"],
  [() => m4, "Checker", "StrongMigrations::Checker"],
  [() => m5, "Checks", "StrongMigrations::Checks"],
  [() => m11, "Error", "StrongMigrations::Error"],
  [() => m7, "Migration", "StrongMigrations::Migration"],
  [() => m6, "MigrationContext", "StrongMigrations::MigrationContext"],
  [() => m8, "Migrator", "StrongMigrations::Migrator"],
  [() => m9, "SafeMethods", "StrongMigrations::SafeMethods"],
  [() => m10, "SchemaDumper", "StrongMigrations::SchemaDumper"],
  [() => m11, "UnsafeMigration", "StrongMigrations::UnsafeMigration"],
  [() => m11, "UnsupportedVersion", "StrongMigrations::UnsupportedVersion"],
  [() => m10, "WrappedConnection", "StrongMigrations::WrappedConnection"],
]);
