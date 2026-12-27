import { main } from "./app-compare.js";
import { planGems } from "./gem-order.js";
import { gem } from "./gem-compare.js";
import { gemInit } from "./gem-init.js";
import { init } from "./init.js";
import { findConfigFile, loadApp } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { plan } from "./plan.js";
import { scaffold } from "./scaffold.js";
import { Dir, rbArgv, setExitCode, stderr } from "./sibling.js";

try {
  const [command, ...rest] = rbArgv();
  const app = async () => loadApp(await findConfigFile(Dir.pwd()));
  if (command === "init") setExitCode(await init(Dir.pwd(), rest));
  else if (command === "scaffold") setExitCode(await scaffold(await app(), rest));
  else if (command === "gem" && rest[0] === "init") {
    setExitCode(await gemInit(await app(), rest.slice(1)));
  } else if (command === "gem") setExitCode(await gem(rest));
  else if (command === "plan" && rest[0] === "gems") {
    setExitCode(await planGems(await app(), rest.slice(1)));
  } else if (command === "plan") setExitCode(await plan(await app(), rest));
  else setExitCode(await main(await app(), rbArgv()));
} catch (error) {
  if (!(error instanceof ParityError)) throw error;
  stderr.write(`trails-parity: ${error.message}\n`);
  setExitCode(1);
}
