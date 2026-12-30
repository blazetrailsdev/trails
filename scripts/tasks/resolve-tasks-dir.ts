import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { env } from "@blazetrails/ruby-compat/process-adapter";

/**
 * The tasks checkout to read: `$TASKS_DIR`, then `$RFCS_DIR`, then `<cwd>/tasks`
 * when it is a checkout, then the clone under `$HOME`. A blank variable counts
 * as unset. `tasks.sh` looks in the same places in the same order.
 */
export async function resolveTasksDir(
  cwd: string,
  vars: Readonly<Record<string, string | undefined>> = env,
): Promise<string> {
  const explicit = vars.TASKS_DIR?.trim() || vars.RFCS_DIR?.trim();
  if (explicit) return explicit;
  const local = `${cwd}/tasks`;
  if (await getFs().exists(`${local}/.git`)) return local;
  if (!vars.HOME) throw new Error(`no tasks checkout at ${local}: set $TASKS_DIR or $HOME`);
  return `${vars.HOME}/github/blazetrailsdev/tasks`;
}
