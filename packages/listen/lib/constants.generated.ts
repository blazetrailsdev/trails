import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./event/config.js";
import * as m1 from "./event/processor.js";
import * as m2 from "./event/queue.js";
import * as m3 from "./listener.js";
import * as m4 from "./queue-optimizer.js";
import * as m5 from "./silencer.js";
import * as m6 from "./silencer/controller.js";

defineConstants([
  [() => m0, "Config", "Listen::Event::Config"],
  [() => m1, "Processor", "Listen::Event::Processor"],
  [() => m2, "Queue", "Listen::Event::Queue"],
  [() => m2, "Config", "Listen::Event::Queue::Config"],
  [() => m3, "Listener", "Listen::Listener"],
  [() => m4, "QueueOptimizer", "Listen::QueueOptimizer"],
  [() => m4, "Config", "Listen::QueueOptimizer::Config"],
  [() => m5, "Silencer", "Listen::Silencer"],
  [() => m6, "Controller", "Listen::Silencer::Controller"],
]);
