import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./adapters/active-record.js";
import * as m1 from "./base.js";
import * as m2 from "./to-adapter.js";

defineConstants([
  [() => m0, "ActiveRecord", "OrmAdapter::ActiveRecord"],
  [() => m1, "Base", "OrmAdapter::Base"],
  [() => m1, "NotSupportedError", "OrmAdapter::NotSupportedError"],
  [() => m2, "ToAdapter", "OrmAdapter::ToAdapter"],
]);
