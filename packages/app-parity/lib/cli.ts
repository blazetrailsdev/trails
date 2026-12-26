import { main } from "./app-compare.js";
import { init } from "./init.js";
import { findConfigFile, loadApp } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { Dir, rbArgv, setExitCode, stderr } from "./sibling.js";

try {
  const [command, ...rest] = rbArgv();
  setExitCode(
    command === "init"
      ? await init(Dir.pwd(), rest)
      : await main(await loadApp(await findConfigFile(Dir.pwd())), rbArgv()),
  );
} catch (error) {
  if (!(error instanceof ParityError)) throw error;
  stderr.write(`trails-parity: ${error.message}\n`);
  setExitCode(1);
}
