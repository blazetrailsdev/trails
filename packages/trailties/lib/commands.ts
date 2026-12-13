import "@blazetrails/activesupport/node";
import { Handler } from "@blazetrails/rackup";
import { SystemExit, exit, rbArgv, setExitCode } from "@blazetrails/ruby-compat/process-adapter";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { invoke } from "./command.js";
import "./constants.generated.js";

const aliases: Readonly<Record<string, string>> = {
  g: "generate",
  d: "destroy",
  c: "console",
  s: "server",
  db: "dbconsole",
  r: "runner",
  t: "test",
};

let command = rbArgv().shift() ?? "";
command = (Object.hasOwn(aliases, command) ? aliases[command] : undefined) ?? command;

try {
  await invoke(command, rbArgv());
} catch (error) {
  if (error instanceof SystemExit) {
    setExitCode(error.status);
  } else if (error instanceof Exception && excBacktrace(error)?.length === 0) {
    STDERR.puts(`bin/trails: ${error.detailedMessage({ highlight: false })}`);
    exit(1);
  } else {
    throw error;
  }
}

/** @inventedArm if — CONVERGEABLE node-handler-run-blocks-while-serving */
if (Handler.Node?.server == null) exit();
