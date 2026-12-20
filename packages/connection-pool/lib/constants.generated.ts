import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./connection-pool.js";
import * as m1 from "./fork.js";
import * as m2 from "./timed-stack.js";
import * as m3 from "./wrapper.js";

defineConstants([
  [() => m0, "ConnectionPool.Error", "ConnectionPool::Error"],
  [() => m1, "ForkTracker", "ConnectionPool::ForkTracker"],
  [() => m0, "ConnectionPool.PoolShuttingDownError", "ConnectionPool::PoolShuttingDownError"],
  [() => m2, "TimedStack", "ConnectionPool::TimedStack"],
  [() => m0, "ConnectionPool.TimeoutError", "ConnectionPool::TimeoutError"],
  [() => m3, "Wrapper", "ConnectionPool::Wrapper"],
]);
