import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { camelize } from "@blazetrails/activesupport";
import { toS } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { ActiveJob, QueueAdapters } from "./namespaces.js";
import "./queue-adapters/abstract-adapter.js";
import "./queue-adapters/async-adapter.js";
import "./queue-adapters/inline-adapter.js";
import "./queue-adapters/test-adapter.js";

QueueAdapters.autoload("AbstractAdapter");
QueueAdapters.autoload("AsyncAdapter");
QueueAdapters.autoload("InlineAdapter");
QueueAdapters.autoload("TestAdapter");

const ADAPTER = "Adapter";

export { QueueAdapters };

export function lookup(name: string): unknown {
  return constGet(QueueAdapters, camelize(isSymbol(name) ? symbolToS(name) : toS(name)) + ADAPTER);
}
Object.assign(QueueAdapters, { lookup });

ActiveJob.QueueAdapters = QueueAdapters;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => QueueAdapters, null, "ActiveJob::QueueAdapters"]]);
