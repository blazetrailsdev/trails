import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { afterAll, beforeAll } from "vitest";
import { ambientConnection } from "../../../activerecord/test/support/rocket-tables.js";

type Connection = Awaited<ReturnType<typeof ambientConnection>>;
type TableBlock = Extract<Parameters<Connection["createTable"]>[1], (...args: never[]) => unknown>;

const aasmState: TableBlock = (t) => {
  t.string("aasm_state");
};
const status: TableBlock = (t) => {
  t.string("status");
};
const nameAndStatus: TableBlock = (t) => {
  t.string("name");
  t.string("status");
};
const transactor: TableBlock = (t) => {
  t.string("name");
  t.string("status");
  t.integer("worker_id");
};

const TABLES: Record<string, TableBlock> = {
  gates: aasmState,
  multiple_gates: aasmState,
  aasm_readers: aasmState,
  writers: aasmState,
  transients: aasmState,
  no_scopes: aasmState,
  multiple_no_scopes: aasmState,
  no_direct_assignments: aasmState,
  multiple_no_direct_assignments: aasmState,
  thieves: aasmState,
  multiple_thieves: aasmState,
  localizer_test_models: aasmState,
  persisted_states: aasmState,
  provided_and_persisted_states: aasmState,
  with_enums: aasmState,
  with_enum_without_columns: aasmState,
  multiple_with_enum_without_columns: aasmState,
  with_true_enums: aasmState,
  with_false_enums: aasmState,
  false_states: aasmState,
  multiple_with_enums: aasmState,
  multiple_with_true_enums: aasmState,
  multiple_with_false_enums: aasmState,
  multiple_false_states: aasmState,
  readme_jobs: aasmState,

  simple_new_dsls: status,
  multiple_simple_new_dsls: status,
  implemented_abstract_class_dsls: status,
  aasm_users: status,
  multiple_namespaceds: status,

  complex_active_record_examples: (t) => {
    t.string("left");
    t.string("right");
  },

  works: status,

  validators: nameAndStatus,
  multiple_validators: nameAndStatus,
  workers: nameAndStatus,
  invalid_persistors: nameAndStatus,
  multiple_invalid_persistors: nameAndStatus,
  silent_persistors: nameAndStatus,
  multiple_silent_persistors: nameAndStatus,
  active_record_callbacks: nameAndStatus,

  transactors: transactor,
  no_lock_transactors: transactor,
  lock_transactors: transactor,
  lock_no_wait_transactors: transactor,
  no_transactors: transactor,
  multiple_transactors: transactor,

  basic_active_record_two_state_machines_examples: (t) => {
    t.string("search");
    t.string("sync");
  },

  instance_level_skip_validation_examples: (t) => {
    t.string("state");
    t.string("some_string");
  },

  timestamp_examples: (t) => {
    t.string("aasm_state");
    t.datetime("opened_at");
  },
};

export function loadSchema(...models: unknown[]): void {
  const klasses = models as (typeof Base)[];
  const tables = new Set(klasses.map((klass) => klass.tableName as string));

  beforeAll(async () => {
    const connection = await ambientConnection();
    for (const table of tables) await connection.createTable(table, { force: true }, TABLES[table]);
    for (const klass of klasses) {
      constSet(TopLevel, klass.name, klass);
      await klass.loadSchema();
    }
  });

  afterAll(async () => {
    const connection = await ambientConnection();
    for (const klass of klasses) rbModRemoveConst(TopLevel, klass.name);
    for (const table of tables) await connection.dropTable(table, { ifExists: true });
  });
}
