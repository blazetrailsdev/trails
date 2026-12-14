import "@blazetrails/activesupport/node";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { argv, exit } from "@blazetrails/ruby-compat/process-adapter";
import { TestUnitReporter } from "../test-unit/reporter.js";
import { Runner } from "../test-unit/runner.js";

TestUnitReporter.executable = "bin/test";

const ARGV = argv.slice(2);
Runner.parseOptions(ARGV);
try {
  await Runner.run(ARGV);
} catch (error) {
  if (!(error instanceof Exception && excBacktrace(error)?.length === 0)) throw error;
  STDERR.puts(`${TestUnitReporter.executable}: ${error.detailedMessage({ highlight: false })}`);
  exit(1);
}
