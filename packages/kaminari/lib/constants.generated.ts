import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./actionview/action-view-extension.js";
import * as m1 from "./activerecord/active-record-extension.js";
import * as m2 from "./activerecord/active-record-model-extension.js";
import * as m3 from "./activerecord/active-record-relation-methods.js";
import * as m4 from "./config.js";
import * as m5 from "./core/version.js";
import * as m6 from "./exceptions.js";
import * as m7 from "./helpers/helper-methods.js";
import * as m8 from "./helpers/paginator.js";
import * as m9 from "./helpers/tags.js";
import * as m10 from "./models/array-extension.js";
import * as m11 from "./models/configuration-methods.js";
import * as m12 from "./models/page-scope-methods.js";

defineConstants([
  [() => m0, "ActionViewExtension", "Kaminari::ActionViewExtension"],
  [() => m0, "LogSubscriberSilencer", "Kaminari::ActionViewExtension::LogSubscriberSilencer"],
  [() => m1, "ActiveRecordExtension", "Kaminari::ActiveRecordExtension"],
  [() => m1, "ClassMethods", "Kaminari::ActiveRecordExtension::ClassMethods"],
  [() => m2, "ActiveRecordModelExtension", "Kaminari::ActiveRecordModelExtension"],
  [() => m2, "ActiveRecordPageScope", "Kaminari::ActiveRecordPageScope"],
  [() => m3, "ActiveRecordRelationMethods", "Kaminari::ActiveRecordRelationMethods"],
  [() => m4, "Config", "Kaminari::Config"],
  [() => m11, "ConfigurationMethods", "Kaminari::ConfigurationMethods"],
  [() => m11, "ClassMethods", "Kaminari::ConfigurationMethods::ClassMethods"],
  [() => m5, "Core", "Kaminari::Core"],
  [() => m9, "FirstPage", "Kaminari::Helpers::FirstPage"],
  [() => m9, "Gap", "Kaminari::Helpers::Gap"],
  [() => m7, "HelperMethods", "Kaminari::Helpers::HelperMethods"],
  [() => m9, "LastPage", "Kaminari::Helpers::LastPage"],
  [() => m9, "Link", "Kaminari::Helpers::Link"],
  [() => m9, "NextPage", "Kaminari::Helpers::NextPage"],
  [() => m9, "Page", "Kaminari::Helpers::Page"],
  [() => m8, "Paginator", "Kaminari::Helpers::Paginator"],
  [() => m8, "PageProxy", "Kaminari::Helpers::Paginator::PageProxy"],
  [() => m9, "PrevPage", "Kaminari::Helpers::PrevPage"],
  [() => m9, "Tag", "Kaminari::Helpers::Tag"],
  [() => m7, "UrlHelper", "Kaminari::Helpers::UrlHelper"],
  [() => m12, "PageScopeMethods", "Kaminari::PageScopeMethods"],
  [() => m10, "PaginatableArray", "Kaminari::PaginatableArray"],
  [() => m3, "PaginatableWithoutCount", "Kaminari::PaginatableWithoutCount"],
  [() => m3, "LimitValueSetter", "Kaminari::PaginatableWithoutCount::LimitValueSetter"],
  [() => m6, "ZeroPerPageOperation", "Kaminari::ZeroPerPageOperation"],
]);
