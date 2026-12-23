/** The root of the repository a parity command runs in, and its `parity.config.ts`. */
import { dirname } from "path";

import { importParityConfig, requireParityConfig, type ParityConfig } from "./config.js";

const configFile = await requireParityConfig(process.cwd());

export const ROOT_DIR = dirname(configFile);

export const parityConfig: ParityConfig = await importParityConfig(configFile);
