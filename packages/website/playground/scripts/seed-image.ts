import { Dir } from "@blazetrails/ruby-compat/dir";
import { rbArgv } from "@blazetrails/ruby-compat/process-adapter";

Dir.chdir(rbArgv()[0]);
await import(`${rbArgv()[0]}config/environment.ts`);
const { Base } = await import("@blazetrails/activerecord");
const { DatabaseTasks } = await import("@blazetrails/activerecord/tasks/database-tasks.js");
await DatabaseTasks.prepareAll();
await Base.connectionHandler.clearAllConnectionsBang("all");
