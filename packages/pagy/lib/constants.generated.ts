import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./classes/calendar/calendar.js";
import * as m1 from "./classes/calendar/day.js";
import * as m2 from "./classes/calendar/month.js";
import * as m3 from "./classes/calendar/quarter.js";
import * as m4 from "./classes/calendar/unit.js";
import * as m5 from "./classes/calendar/week.js";
import * as m6 from "./classes/calendar/year.js";
import * as m7 from "./classes/exceptions.js";
import * as m8 from "./classes/keyset/adapters/active-record.js";
import * as m9 from "./classes/keyset/keynav.js";
import * as m10 from "./classes/keyset/keyset.js";
import * as m11 from "./classes/offset/countish.js";
import * as m12 from "./classes/offset/countless.js";
import * as m13 from "./classes/offset/offset.js";
import * as m14 from "./classes/request.js";
import * as m15 from "./deprecated.js";
import * as m16 from "./modules/abilities/configurable.js";
import * as m17 from "./modules/abilities/countable.js";
import * as m18 from "./modules/abilities/linkable.js";
import * as m19 from "./modules/abilities/rangeable.js";
import * as m20 from "./modules/abilities/shiftable.js";
import * as m21 from "./modules/b64.js";
import * as m22 from "./modules/console.js";
import * as m23 from "./modules/i18n/i18n.js";
import * as m24 from "./modules/i18n/p11n.js";
import * as m25 from "./modules/i18n/p11n/arabic.js";
import * as m26 from "./modules/i18n/p11n/east-slavic.js";
import * as m27 from "./modules/i18n/p11n/one-other.js";
import * as m28 from "./modules/i18n/p11n/one-upto-two-other.js";
import * as m29 from "./modules/i18n/p11n/other.js";
import * as m30 from "./modules/i18n/p11n/polish.js";
import * as m31 from "./modules/i18n/p11n/romanian.js";
import * as m32 from "./modules/i18n/p11n/west-slavic.js";
import * as m33 from "./next.js";
import * as m34 from "./tasks/sync.js";
import * as m35 from "./toolbox/helpers/loaders.js";
import * as m36 from "./toolbox/paginators/calendar.js";
import * as m37 from "./toolbox/paginators/countish.js";
import * as m38 from "./toolbox/paginators/countless.js";
import * as m39 from "./toolbox/paginators/keynav-js.js";
import * as m40 from "./toolbox/paginators/keyset.js";
import * as m41 from "./toolbox/paginators/offset.js";

defineConstants([
  [() => m21, "B64", "Pagy::B64"],
  [() => m0, "Calendar", "Pagy::Calendar"],
  [() => m1, "Day", "Pagy::Calendar::Day"],
  [() => m2, "Month", "Pagy::Calendar::Month"],
  [() => m3, "Quarter", "Pagy::Calendar::Quarter"],
  [() => m4, "Unit", "Pagy::Calendar::Unit"],
  [() => m5, "Week", "Pagy::Calendar::Week"],
  [() => m6, "Year", "Pagy::Calendar::Year"],
  [() => m36, "CalendarPaginator", "Pagy::CalendarPaginator"],
  [() => m16, "Configurable", "Pagy::Configurable"],
  [() => m22, "Console", "Pagy::Console"],
  [() => m22, "Collection", "Pagy::Console::Collection"],
  [() => m17, "Countable", "Pagy::Countable"],
  [() => m37, "CountishPaginator", "Pagy::CountishPaginator"],
  [() => m38, "CountlessPaginator", "Pagy::CountlessPaginator"],
  [() => m15, "Deprecated", "Pagy::Deprecated"],
  [() => m15, "Countless", "Pagy::Deprecated::Countless"],
  [() => m15, "Keynav", "Pagy::Deprecated::Keynav"],
  [() => m15, "Offset", "Pagy::Deprecated::Offset"],
  [() => m15, "Pagy", "Pagy::Deprecated::Pagy"],
  [() => m15, "Request", "Pagy::Deprecated::Request"],
  [() => m33, "Discontinued", "Pagy::Discontinued"],
  [() => m18, "EscapedValue", "Pagy::EscapedValue"],
  [() => m35, "HelperLoader", "Pagy::HelperLoader"],
  [() => m23, "I18n", "Pagy::I18n"],
  [() => m23, "KeyError", "Pagy::I18n::KeyError"],
  [() => m24, "P11n", "Pagy::I18n::P11n"],
  [() => m25, "Arabic", "Pagy::I18n::P11n::Arabic"],
  [() => m26, "EastSlavic", "Pagy::I18n::P11n::EastSlavic"],
  [() => m27, "OneOther", "Pagy::I18n::P11n::OneOther"],
  [() => m28, "OneUptoTwoOther", "Pagy::I18n::P11n::OneUptoTwoOther"],
  [() => m29, "Other", "Pagy::I18n::P11n::Other"],
  [() => m30, "Polish", "Pagy::I18n::P11n::Polish"],
  [() => m31, "Romanian", "Pagy::I18n::P11n::Romanian"],
  [() => m32, "WestSlavic", "Pagy::I18n::P11n::WestSlavic"],
  [() => m7, "InternalError", "Pagy::InternalError"],
  [() => m39, "KeynavJsPaginator", "Pagy::KeynavJsPaginator"],
  [() => m10, "Keyset", "Pagy::Keyset"],
  [() => m10, "ActiveRecord", "Pagy::Keyset::ActiveRecord"],
  [() => m10, "Keyset.Adapters", "Pagy::Keyset::Adapters"],
  [() => m8, "ActiveRecord", "Pagy::Keyset::Adapters::ActiveRecord"],
  [() => m9, "Keynav", "Pagy::Keyset::Keynav"],
  [() => m9, "ActiveRecord", "Pagy::Keyset::Keynav::ActiveRecord"],
  [() => m9, "Sequel", "Pagy::Keyset::Keynav::Sequel"],
  [() => m10, "Sequel", "Pagy::Keyset::Sequel"],
  [() => m40, "KeysetPaginator", "Pagy::KeysetPaginator"],
  [() => m18, "Linkable", "Pagy::Linkable"],
  [() => m18, "QueryUtils", "Pagy::Linkable::QueryUtils"],
  [() => m33, "NextError", "Pagy::NextError"],
  [() => m35, "NumericHelperLoader", "Pagy::NumericHelperLoader"],
  [() => m13, "Offset", "Pagy::Offset"],
  [() => m11, "Countish", "Pagy::Offset::Countish"],
  [() => m12, "Countless", "Pagy::Offset::Countless"],
  [() => m41, "OffsetPaginator", "Pagy::OffsetPaginator"],
  [() => m7, "OptionError", "Pagy::OptionError"],
  [() => m19, "Rangeable", "Pagy::Rangeable"],
  [() => m7, "RangeError", "Pagy::RangeError"],
  [() => m14, "Request", "Pagy::Request"],
  [() => m20, "Shiftable", "Pagy::Shiftable"],
  [() => m34, "SyncTask", "Pagy::SyncTask"],
  [() => m7, "TrailsI18nLoadError", "Pagy::TrailsI18nLoadError"],
]);
