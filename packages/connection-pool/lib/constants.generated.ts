import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./connection-pool.js";
import * as m1 from "./timed-stack.js";
import * as m2 from "./wrapper.js";

defineConstants([
  [() => m0, "ConnectionPool.Error", "ConnectionPool::Error"],
  [() => m0, "ConnectionPool.PoolShuttingDownError", "ConnectionPool::PoolShuttingDownError"],
  [() => m1, "TimedStack", "ConnectionPool::TimedStack"],
  [() => m0, "ConnectionPool.TimeoutError", "ConnectionPool::TimeoutError"],
  [() => m2, "Wrapper", "ConnectionPool::Wrapper"],
]);
