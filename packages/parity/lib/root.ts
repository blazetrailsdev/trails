/**
 * The repository a parity command runs in: the directory of the root
 * `parity.config.ts` nearest the working directory, and that config, loaded
 * once. `bin/parity.js` moves to it before it imports a gate.
 */
import { dirname } from "path";

import { importParityConfig, requireParityConfig, type ParityConfig } from "./config.js";

const configFile = await requireParityConfig(process.cwd());

export const ROOT_DIR = dirname(configFile);

export const parityConfig: ParityConfig = await importParityConfig(configFile);
