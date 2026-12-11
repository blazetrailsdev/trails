import { deprecator } from "../deprecator.js";
import { DeprecatedConstantProxy } from "../deprecation/proxy-wrappers.js";

export const LoadInterlockAwareMonitor = new DeprecatedConstantProxy(
  "ActiveSupport::Concurrency::LoadInterlockAwareMonitor",
  "::Monitor",
  deprecator(),
  {
    message:
      "ActiveSupport::Concurrency::LoadInterlockAwareMonitor is deprecated and will be " +
      "removed in Rails 9.0. Use Monitor directly instead, as the loading interlock is " +
      "no longer used.",
  },
);
