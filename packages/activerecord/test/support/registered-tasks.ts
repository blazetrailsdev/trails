import type { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { DatabaseTasks } from "../../lib/tasks/database-tasks.js";
import "../../lib/tasks/mysql-database-tasks.js";
import "../../lib/tasks/postgresql-database-tasks.js";
import "../../lib/tasks/sqlite-database-tasks.js";

const registry = DatabaseTasks as unknown as { tasks: Hash<unknown, unknown> };
const builtinTasks = rbObjDup(registry.tasks);

export function resetRegisteredTasks(): void {
  registry.tasks = rbObjDup(builtinTasks);
}
