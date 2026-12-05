/** @internal */

import { ExecutionWrapper } from "./execution-wrapper.js";
import type { TestHelper } from "./executor/test-helper.js";

export class Executor extends ExecutionWrapper {
  declare static TestHelper: typeof TestHelper;
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Executor, null, "ActiveSupport::Executor"]]);
