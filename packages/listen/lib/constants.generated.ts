import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./error.js";
import * as m1 from "./event/config.js";
import * as m2 from "./event/loop.js";
import * as m3 from "./event/processor.js";
import * as m4 from "./event/queue.js";
import * as m5 from "./fsm.js";
import * as m6 from "./listener.js";
import * as m7 from "./monotonic-time.js";
import * as m8 from "./queue-optimizer.js";
import * as m9 from "./silencer.js";
import * as m10 from "./silencer/controller.js";
import * as m11 from "./thread.js";

defineConstants([
  [() => m0, "Error", "Listen::Error"],
  [() => m0, "INotifyMaxWatchesExceeded", "Listen::Error::INotifyMaxWatchesExceeded"],
  [() => m0, "NotStarted", "Listen::Error::NotStarted"],
  [() => m0, "SymlinkLoop", "Listen::Error::SymlinkLoop"],
  [() => m1, "Config", "Listen::Event::Config"],
  [() => m2, "Loop", "Listen::Event::Loop"],
  [() => m3, "Processor", "Listen::Event::Processor"],
  [() => m4, "Queue", "Listen::Event::Queue"],
  [() => m4, "Config", "Listen::Event::Queue::Config"],
  [() => m5, "FSM", "Listen::FSM"],
  [() => m5, "ClassMethods", "Listen::FSM::ClassMethods"],
  [() => m5, "State", "Listen::FSM::State"],
  [() => m6, "Listener", "Listen::Listener"],
  [() => m7, "MonotonicTime", "Listen::MonotonicTime"],
  [() => m8, "QueueOptimizer", "Listen::QueueOptimizer"],
  [() => m8, "Config", "Listen::QueueOptimizer::Config"],
  [() => m9, "Silencer", "Listen::Silencer"],
  [() => m10, "Controller", "Listen::Silencer::Controller"],
  [() => m11, "Thread", "Listen::Thread"],
]);
