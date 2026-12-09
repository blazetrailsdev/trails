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
import * as m14 from "./classes/offset/search.js";
import * as m15 from "./classes/request.js";
import * as m16 from "./deprecated.js";
import * as m17 from "./modules/abilities/configurable.js";
import * as m18 from "./modules/abilities/countable.js";
import * as m19 from "./modules/abilities/linkable.js";
import * as m20 from "./modules/abilities/rangeable.js";
import * as m21 from "./modules/abilities/shiftable.js";
import * as m22 from "./modules/b64.js";
import * as m23 from "./modules/console.js";
import * as m24 from "./modules/i18n/i18n.js";
import * as m25 from "./modules/i18n/p11n.js";
import * as m26 from "./modules/i18n/p11n/arabic.js";
import * as m27 from "./modules/i18n/p11n/east-slavic.js";
import * as m28 from "./modules/i18n/p11n/one-other.js";
import * as m29 from "./modules/i18n/p11n/one-upto-two-other.js";
import * as m30 from "./modules/i18n/p11n/other.js";
import * as m31 from "./modules/i18n/p11n/polish.js";
import * as m32 from "./modules/i18n/p11n/romanian.js";
import * as m33 from "./modules/i18n/p11n/west-slavic.js";
import * as m34 from "./modules/searcher.js";
import * as m35 from "./next.js";
import * as m36 from "./tasks/sync.js";
import * as m37 from "./toolbox/helpers/loaders.js";
import * as m38 from "./toolbox/paginators/calendar.js";
import * as m39 from "./toolbox/paginators/countish.js";
import * as m40 from "./toolbox/paginators/countless.js";
import * as m41 from "./toolbox/paginators/elasticsearch-trails.js";
import * as m42 from "./toolbox/paginators/keynav-js.js";
import * as m43 from "./toolbox/paginators/keyset.js";
import * as m44 from "./toolbox/paginators/meilisearch.js";
import * as m45 from "./toolbox/paginators/offset.js";
import * as m46 from "./toolbox/paginators/searchkick.js";
import * as m47 from "./toolbox/paginators/trails-active-search.js";
import * as m48 from "./toolbox/paginators/typesense-trails.js";

defineConstants([
  [() => m22, "B64", "Pagy::B64"],
  [() => m0, "Calendar", "Pagy::Calendar"],
  [() => m1, "Day", "Pagy::Calendar::Day"],
  [() => m2, "Month", "Pagy::Calendar::Month"],
  [() => m3, "Quarter", "Pagy::Calendar::Quarter"],
  [() => m4, "Unit", "Pagy::Calendar::Unit"],
  [() => m5, "Week", "Pagy::Calendar::Week"],
  [() => m6, "Year", "Pagy::Calendar::Year"],
  [() => m38, "CalendarPaginator", "Pagy::CalendarPaginator"],
  [() => m17, "Configurable", "Pagy::Configurable"],
  [() => m23, "Console", "Pagy::Console"],
  [() => m23, "Collection", "Pagy::Console::Collection"],
  [() => m18, "Countable", "Pagy::Countable"],
  [() => m39, "CountishPaginator", "Pagy::CountishPaginator"],
  [() => m40, "CountlessPaginator", "Pagy::CountlessPaginator"],
  [() => m16, "Deprecated", "Pagy::Deprecated"],
  [() => m16, "Countless", "Pagy::Deprecated::Countless"],
  [() => m16, "Keynav", "Pagy::Deprecated::Keynav"],
  [() => m16, "Offset", "Pagy::Deprecated::Offset"],
  [() => m16, "Pagy", "Pagy::Deprecated::Pagy"],
  [() => m16, "Request", "Pagy::Deprecated::Request"],
  [() => m35, "Discontinued", "Pagy::Discontinued"],
  [() => m14, "ElasticsearchTrails", "Pagy::ElasticsearchTrails"],
  [() => m41, "ElasticsearchTrailsPaginator", "Pagy::ElasticsearchTrailsPaginator"],
  [() => m19, "EscapedValue", "Pagy::EscapedValue"],
  [() => m37, "HelperLoader", "Pagy::HelperLoader"],
  [() => m24, "I18n", "Pagy::I18n"],
  [() => m24, "KeyError", "Pagy::I18n::KeyError"],
  [() => m25, "P11n", "Pagy::I18n::P11n"],
  [() => m26, "Arabic", "Pagy::I18n::P11n::Arabic"],
  [() => m27, "EastSlavic", "Pagy::I18n::P11n::EastSlavic"],
  [() => m28, "OneOther", "Pagy::I18n::P11n::OneOther"],
  [() => m29, "OneUptoTwoOther", "Pagy::I18n::P11n::OneUptoTwoOther"],
  [() => m30, "Other", "Pagy::I18n::P11n::Other"],
  [() => m31, "Polish", "Pagy::I18n::P11n::Polish"],
  [() => m32, "Romanian", "Pagy::I18n::P11n::Romanian"],
  [() => m33, "WestSlavic", "Pagy::I18n::P11n::WestSlavic"],
  [() => m7, "InternalError", "Pagy::InternalError"],
  [() => m42, "KeynavJsPaginator", "Pagy::KeynavJsPaginator"],
  [() => m10, "Keyset", "Pagy::Keyset"],
  [() => m10, "ActiveRecord", "Pagy::Keyset::ActiveRecord"],
  [() => m10, "Keyset.Adapters", "Pagy::Keyset::Adapters"],
  [() => m8, "ActiveRecord", "Pagy::Keyset::Adapters::ActiveRecord"],
  [() => m9, "Keynav", "Pagy::Keyset::Keynav"],
  [() => m9, "ActiveRecord", "Pagy::Keyset::Keynav::ActiveRecord"],
  [() => m9, "Sequel", "Pagy::Keyset::Keynav::Sequel"],
  [() => m10, "Sequel", "Pagy::Keyset::Sequel"],
  [() => m43, "KeysetPaginator", "Pagy::KeysetPaginator"],
  [() => m19, "Linkable", "Pagy::Linkable"],
  [() => m19, "QueryUtils", "Pagy::Linkable::QueryUtils"],
  [() => m14, "Meilisearch", "Pagy::Meilisearch"],
  [() => m44, "MeilisearchPaginator", "Pagy::MeilisearchPaginator"],
  [() => m35, "NextError", "Pagy::NextError"],
  [() => m37, "NumericHelperLoader", "Pagy::NumericHelperLoader"],
  [() => m13, "Offset", "Pagy::Offset"],
  [() => m11, "Countish", "Pagy::Offset::Countish"],
  [() => m12, "Countless", "Pagy::Offset::Countless"],
  [() => m45, "OffsetPaginator", "Pagy::OffsetPaginator"],
  [() => m7, "OptionError", "Pagy::OptionError"],
  [() => m20, "Rangeable", "Pagy::Rangeable"],
  [() => m7, "RangeError", "Pagy::RangeError"],
  [() => m15, "Request", "Pagy::Request"],
  [() => m14, "Search", "Pagy::Search"],
  [() => m14, "Arguments", "Pagy::Search::Arguments"],
  [() => m14, "SearchBase", "Pagy::SearchBase"],
  [() => m34, "Searcher", "Pagy::Searcher"],
  [() => m14, "Searchkick", "Pagy::Searchkick"],
  [() => m46, "SearchkickPaginator", "Pagy::SearchkickPaginator"],
  [() => m21, "Shiftable", "Pagy::Shiftable"],
  [() => m36, "SyncTask", "Pagy::SyncTask"],
  [() => m14, "TrailsActiveSearch", "Pagy::TrailsActiveSearch"],
  [() => m47, "TrailsActiveSearchPaginator", "Pagy::TrailsActiveSearchPaginator"],
  [() => m7, "TrailsI18nLoadError", "Pagy::TrailsI18nLoadError"],
  [() => m14, "TypesenseTrails", "Pagy::TypesenseTrails"],
  [() => m48, "TypesenseTrailsPaginator", "Pagy::TypesenseTrailsPaginator"],
]);
