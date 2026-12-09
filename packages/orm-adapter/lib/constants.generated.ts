import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./adapters/active-record.js";
import * as m1 from "./base.js";
import * as m2 from "./orm-adapter.js";
import * as m3 from "./to-adapter.js";

defineConstants([
  [() => m2, "OrmAdapter", "OrmAdapter"],
  [() => m0, "ActiveRecord", "OrmAdapter::ActiveRecord"],
  [() => m1, "Base", "OrmAdapter::Base"],
  [() => m1, "NotSupportedError", "OrmAdapter::NotSupportedError"],
  [() => m3, "ToAdapter", "OrmAdapter::ToAdapter"],
]);
