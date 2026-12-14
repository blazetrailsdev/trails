import type { STDERR } from "@blazetrails/ruby-compat/io";

export class Options {
  alwaysMultitask: boolean | null = null;
  backtrace: boolean | null = null;
  buildAll: boolean | null = null;
  dryrun: boolean | null = null;
  ignoreDeprecate: boolean | null = null;
  ignoreSystem: boolean | null = null;
  jobStats: boolean | string | null = null;
  loadSystem: boolean | null = null;
  nosearch: boolean | null = null;
  rakelib: string[] | null = null;
  showAllTasks: boolean | null = null;
  showPrereqs: boolean | null = null;
  showTaskPattern: RegExp | null = null;
  showTasks: string | null = null;
  silent: boolean | null = null;
  suppressBacktracePattern: RegExp | null = null;
  threadPoolSize: number | null = null;
  trace: boolean | null = null;
  traceOutput: typeof STDERR | null = null;
  traceRules: boolean | null = null;
}
