import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./arguments.js";
import * as m1 from "./base.js";
import * as m2 from "./callbacks.js";
import * as m3 from "./configured-job.js";
import * as m4 from "./core.js";
import * as m5 from "./enqueuing.js";
import * as m6 from "./exceptions.js";
import * as m7 from "./execution-state.js";
import * as m8 from "./execution.js";
import * as m9 from "./gem-version.js";
import * as m10 from "./instrumentation.js";
import * as m11 from "./log-subscriber.js";
import * as m12 from "./logging.js";
import * as m13 from "./queue-adapter.js";
import * as m14 from "./queue-adapters.js";
import * as m15 from "./queue-adapters/abstract-adapter.js";
import * as m16 from "./queue-adapters/async-adapter.js";
import * as m17 from "./queue-adapters/inline-adapter.js";
import * as m18 from "./queue-adapters/test-adapter.js";
import * as m19 from "./queue-name.js";
import * as m20 from "./queue-priority.js";
import * as m21 from "./serializers.js";
import * as m22 from "./serializers/big-decimal-serializer.js";
import * as m23 from "./serializers/date-serializer.js";
import * as m24 from "./serializers/date-time-serializer.js";
import * as m25 from "./serializers/duration-serializer.js";
import * as m26 from "./serializers/module-serializer.js";
import * as m27 from "./serializers/object-serializer.js";
import * as m28 from "./serializers/range-serializer.js";
import * as m29 from "./serializers/symbol-serializer.js";
import * as m30 from "./serializers/time-object-serializer.js";
import * as m31 from "./serializers/time-serializer.js";
import * as m32 from "./serializers/time-with-zone-serializer.js";

defineConstants([
  [() => m0, "Arguments", "ActiveJob::Arguments"],
  [() => m1, "Base", "ActiveJob::Base"],
  [() => m2, "Callbacks", "ActiveJob::Callbacks"],
  [() => m2, "ClassMethods", "ActiveJob::Callbacks::ClassMethods"],
  [() => m3, "ConfiguredJob", "ActiveJob::ConfiguredJob"],
  [() => m4, "Core", "ActiveJob::Core"],
  [() => m4, "ClassMethods", "ActiveJob::Core::ClassMethods"],
  [() => m0, "DeserializationError", "ActiveJob::DeserializationError"],
  [() => m5, "EnqueueError", "ActiveJob::EnqueueError"],
  [() => m5, "Enqueuing", "ActiveJob::Enqueuing"],
  [() => m5, "ClassMethods", "ActiveJob::Enqueuing::ClassMethods"],
  [() => m6, "Exceptions", "ActiveJob::Exceptions"],
  [() => m6, "ClassMethods", "ActiveJob::Exceptions::ClassMethods"],
  [() => m8, "Execution", "ActiveJob::Execution"],
  [() => m8, "ClassMethods", "ActiveJob::Execution::ClassMethods"],
  [() => m7, "ExecutionState", "ActiveJob::ExecutionState"],
  [() => m10, "Instrumentation", "ActiveJob::Instrumentation"],
  [() => m12, "Logging", "ActiveJob::Logging"],
  [() => m11, "LogSubscriber", "ActiveJob::LogSubscriber"],
  [() => m13, "QueueAdapter", "ActiveJob::QueueAdapter"],
  [() => m13, "ClassMethods", "ActiveJob::QueueAdapter::ClassMethods"],
  [() => m14, "QueueAdapters", "ActiveJob::QueueAdapters"],
  [() => m15, "AbstractAdapter", "ActiveJob::QueueAdapters::AbstractAdapter"],
  [() => m16, "AsyncAdapter", "ActiveJob::QueueAdapters::AsyncAdapter"],
  [() => m16, "JobWrapper", "ActiveJob::QueueAdapters::AsyncAdapter::JobWrapper"],
  [() => m16, "Scheduler", "ActiveJob::QueueAdapters::AsyncAdapter::Scheduler"],
  [() => m17, "InlineAdapter", "ActiveJob::QueueAdapters::InlineAdapter"],
  [() => m18, "TestAdapter", "ActiveJob::QueueAdapters::TestAdapter"],
  [() => m19, "QueueName", "ActiveJob::QueueName"],
  [() => m19, "ClassMethods", "ActiveJob::QueueName::ClassMethods"],
  [() => m20, "QueuePriority", "ActiveJob::QueuePriority"],
  [() => m20, "ClassMethods", "ActiveJob::QueuePriority::ClassMethods"],
  [() => m0, "SerializationError", "ActiveJob::SerializationError"],
  [() => m21, "Serializers", "ActiveJob::Serializers"],
  [() => m22, "BigDecimalSerializer", "ActiveJob::Serializers::BigDecimalSerializer"],
  [() => m23, "DateSerializer", "ActiveJob::Serializers::DateSerializer"],
  [() => m24, "DateTimeSerializer", "ActiveJob::Serializers::DateTimeSerializer"],
  [() => m25, "DurationSerializer", "ActiveJob::Serializers::DurationSerializer"],
  [() => m26, "ModuleSerializer", "ActiveJob::Serializers::ModuleSerializer"],
  [() => m27, "ObjectSerializer", "ActiveJob::Serializers::ObjectSerializer"],
  [() => m28, "RangeSerializer", "ActiveJob::Serializers::RangeSerializer"],
  [() => m29, "SymbolSerializer", "ActiveJob::Serializers::SymbolSerializer"],
  [() => m30, "TimeObjectSerializer", "ActiveJob::Serializers::TimeObjectSerializer"],
  [() => m31, "TimeSerializer", "ActiveJob::Serializers::TimeSerializer"],
  [() => m32, "TimeWithZoneSerializer", "ActiveJob::Serializers::TimeWithZoneSerializer"],
  [() => m9, "VERSION", "ActiveJob::VERSION"],
]);
