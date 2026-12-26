import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./always-prop.js";
import * as m1 from "./base-prop.js";
import * as m2 from "./big-integers.js";
import * as m3 from "./cached-prop.js";
import * as m4 from "./configuration.js";
import * as m5 from "./controller.js";
import * as m6 from "./current.js";
import * as m7 from "./defer-prop.js";
import * as m8 from "./devtools.js";
import * as m9 from "./devtools/body-capture.js";
import * as m10 from "./devtools/collector.js";
import * as m11 from "./devtools/config.js";
import * as m12 from "./devtools/entry-builder.js";
import * as m13 from "./devtools/entry-store.js";
import * as m14 from "./devtools/middleware.js";
import * as m15 from "./devtools/prop-classifier.js";
import * as m16 from "./devtools/recorder.js";
import * as m17 from "./devtools/redaction.js";
import * as m18 from "./devtools/route-locator.js";
import * as m19 from "./devtools/source-locator.js";
import * as m20 from "./engine.js";
import * as m21 from "./errors.js";
import * as m22 from "./extensions/debug-exceptions.js";
import * as m23 from "./extensions/mapper.js";
import * as m24 from "./extensions/request.js";
import * as m25 from "./flash-extension.js";
import * as m26 from "./helper.js";
import * as m27 from "./ignore-on-first-load-prop.js";
import * as m28 from "./lazy-prop.js";
import * as m29 from "./live-broadcast.js";
import * as m30 from "./live-broadcastable.js";
import * as m31 from "./live-prop.js";
import * as m32 from "./live-stream.js";
import * as m33 from "./merge-prop.js";
import * as m34 from "./meta-tag-builder.js";
import * as m35 from "./meta-tag.js";
import * as m36 from "./middleware.js";
import * as m37 from "./once-prop.js";
import * as m38 from "./optional-prop.js";
import * as m39 from "./precognition.js";
import * as m40 from "./prop-cacheable.js";
import * as m41 from "./prop-evaluator.js";
import * as m42 from "./prop-liveable.js";
import * as m43 from "./prop-mergeable.js";
import * as m44 from "./prop-onceable.js";
import * as m45 from "./props-resolver.js";
import * as m46 from "./props-resolver/dotted-keys.js";
import * as m47 from "./props-resolver/partial-filter.js";
import * as m48 from "./raw-json.js";
import * as m49 from "./renderer.js";
import * as m50 from "./scroll-metadata.js";
import * as m51 from "./scroll-prop.js";
import * as m52 from "./ssr-renderer.js";
import * as m53 from "./ssr.js";
import * as m54 from "./xsrf-cookie-refresh-policy.js";

defineConstants([
  [() => m0, "AlwaysProp", "InertiaRails::AlwaysProp"],
  [() => m1, "BaseProp", "InertiaRails::BaseProp"],
  [() => m2, "BigIntegers", "InertiaRails::BigIntegers"],
  [() => m3, "CachedProp", "InertiaRails::CachedProp"],
  [() => m4, "Configuration", "InertiaRails::Configuration"],
  [() => m5, "Controller", "InertiaRails::Controller"],
  [() => m5, "ClassMethods", "InertiaRails::Controller::ClassMethods"],
  [() => m6, "Current", "InertiaRails::Current"],
  [() => m7, "DeferProp", "InertiaRails::DeferProp"],
  [() => m8, "Devtools", "InertiaRails::Devtools"],
  [() => m9, "BodyCapture", "InertiaRails::Devtools::BodyCapture"],
  [() => m10, "Collector", "InertiaRails::Devtools::Collector"],
  [() => m11, "Config", "InertiaRails::Devtools::Config"],
  [() => m12, "EntryBuilder", "InertiaRails::Devtools::EntryBuilder"],
  [() => m13, "EntryStore", "InertiaRails::Devtools::EntryStore"],
  [() => m14, "Middleware", "InertiaRails::Devtools::Middleware"],
  [() => m15, "PropClassifier", "InertiaRails::Devtools::PropClassifier"],
  [() => m16, "Recorder", "InertiaRails::Devtools::Recorder"],
  [() => m17, "Redaction", "InertiaRails::Devtools::Redaction"],
  [() => m18, "RouteLocator", "InertiaRails::Devtools::RouteLocator"],
  [() => m19, "SourceLocator", "InertiaRails::Devtools::SourceLocator"],
  [() => m21, "DoublePrecognitionError", "InertiaRails::DoublePrecognitionError"],
  [() => m20, "Engine", "InertiaRails::Engine"],
  [() => m21, "Error", "InertiaRails::Error"],
  [() => m25, "FlashExtension", "InertiaRails::FlashExtension"],
  [() => m25, "InertiaFlashScope", "InertiaRails::FlashExtension::InertiaFlashScope"],
  [() => m26, "Helper", "InertiaRails::Helper"],
  [() => m27, "IgnoreOnFirstLoadProp", "InertiaRails::IgnoreOnFirstLoadProp"],
  [() => m22, "InertiaDebugExceptions", "InertiaRails::InertiaDebugExceptions"],
  [() => m23, "InertiaMapper", "InertiaRails::InertiaMapper"],
  [() => m24, "InertiaRequest", "InertiaRails::InertiaRequest"],
  [() => m28, "LazyProp", "InertiaRails::LazyProp"],
  [() => m29, "LiveBroadcast", "InertiaRails::LiveBroadcast"],
  [() => m30, "LiveBroadcastable", "InertiaRails::LiveBroadcastable"],
  [() => m30, "ClassMethods", "InertiaRails::LiveBroadcastable::ClassMethods"],
  [() => m31, "LiveProp", "InertiaRails::LiveProp"],
  [() => m32, "LiveStream", "InertiaRails::LiveStream"],
  [() => m33, "MergeProp", "InertiaRails::MergeProp"],
  [() => m35, "MetaTag", "InertiaRails::MetaTag"],
  [() => m34, "MetaTagBuilder", "InertiaRails::MetaTagBuilder"],
  [() => m36, "Middleware", "InertiaRails::Middleware"],
  [() => m36, "InertiaRailsRequest", "InertiaRails::Middleware::InertiaRailsRequest"],
  [() => m37, "OnceProp", "InertiaRails::OnceProp"],
  [() => m38, "OptionalProp", "InertiaRails::OptionalProp"],
  [() => m39, "Precognition", "InertiaRails::Precognition"],
  [() => m39, "PrecognitionResponse", "InertiaRails::PrecognitionResponse"],
  [() => m40, "PropCacheable", "InertiaRails::PropCacheable"],
  [() => m41, "PropEvaluator", "InertiaRails::PropEvaluator"],
  [() => m42, "PropLiveable", "InertiaRails::PropLiveable"],
  [() => m43, "PropMergeable", "InertiaRails::PropMergeable"],
  [() => m44, "PropOnceable", "InertiaRails::PropOnceable"],
  [() => m45, "PropsResolver", "InertiaRails::PropsResolver"],
  [() => m46, "DottedKeys", "InertiaRails::PropsResolver::DottedKeys"],
  [() => m46, "Key", "InertiaRails::PropsResolver::DottedKeys::Key"],
  [() => m46, "Wrapper", "InertiaRails::PropsResolver::DottedKeys::Wrapper"],
  [() => m47, "PartialFilter", "InertiaRails::PropsResolver::PartialFilter"],
  [() => m48, "RawJson", "InertiaRails::RawJson"],
  [() => m49, "Renderer", "InertiaRails::Renderer"],
  [() => m50, "ScrollMetadata", "InertiaRails::ScrollMetadata"],
  [() => m50, "HashAdapter", "InertiaRails::ScrollMetadata::HashAdapter"],
  [() => m50, "KaminariAdapter", "InertiaRails::ScrollMetadata::KaminariAdapter"],
  [
    () => m50,
    "MissingMetadataAdapterError",
    "InertiaRails::ScrollMetadata::MissingMetadataAdapterError",
  ],
  [() => m50, "PagyAdapter", "InertiaRails::ScrollMetadata::PagyAdapter"],
  [() => m50, "Props", "InertiaRails::ScrollMetadata::Props"],
  [() => m51, "ScrollProp", "InertiaRails::ScrollProp"],
  [() => m53, "SSR", "InertiaRails::SSR"],
  [() => m21, "SSRError", "InertiaRails::SSRError"],
  [() => m52, "SSRRenderer", "InertiaRails::SSRRenderer"],
  [() => m54, "XsrfCookieRefreshPolicy", "InertiaRails::XsrfCookieRefreshPolicy"],
]);
