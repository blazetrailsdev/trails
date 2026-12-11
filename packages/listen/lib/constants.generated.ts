import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./event/config.js";
import * as m1 from "./event/processor.js";
import * as m2 from "./event/queue.js";
import * as m3 from "./listener.js";
import * as m4 from "./monotonic-time.js";
import * as m5 from "./queue-optimizer.js";
import * as m6 from "./silencer.js";
import * as m7 from "./silencer/controller.js";
import * as m8 from "./thread.js";

defineConstants([
  [() => m0, "Config", "Listen::Event::Config"],
  [() => m1, "Processor", "Listen::Event::Processor"],
  [() => m2, "Queue", "Listen::Event::Queue"],
  [() => m2, "Config", "Listen::Event::Queue::Config"],
  [() => m3, "Listener", "Listen::Listener"],
  [() => m4, "MonotonicTime", "Listen::MonotonicTime"],
  [() => m5, "QueueOptimizer", "Listen::QueueOptimizer"],
  [() => m5, "Config", "Listen::QueueOptimizer::Config"],
  [() => m6, "Silencer", "Listen::Silencer"],
  [() => m7, "Controller", "Listen::Silencer::Controller"],
  [() => m8, "Thread", "Listen::Thread"],
]);
