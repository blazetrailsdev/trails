import type { Base } from "./base.js";

/** @noRailsEquivalent PERMANENT */
export interface ConfigurationLogger {
  warn(message: string): boolean | void;
}

export class Configuration {
  static hideWarnings: boolean | null = null;

  column: string | null = null;
  whinyTransitions: boolean | null = null;
  createScopes: boolean | null = null;
  whinyPersistence: boolean | null = null;
  skipValidationOnSave: boolean | null = null;
  useTransactions: boolean | null = null;
  requiresNewTransaction: boolean | null = null;
  requiresLock: boolean | string | null = null;
  timestamps: boolean | null = null;
  noDirectAssignment: boolean | null = null;
  withKlass: typeof Base | null = null;
  enum: boolean | string | null = null;
  namespace: boolean | string | null = null;
  logger: ConfigurationLogger | null = null;
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Configuration, null, "AASM::Configuration"]]);
