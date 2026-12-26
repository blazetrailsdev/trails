import { InertiaRails } from "@blazetrails/inertia";
import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function () {
  this.mount(InertiaRails.Engine, { at: "/inertia-rails" });

  this.get("devtools_props", { to: "inertia_devtools_test#props" });
  this.get("devtools_plain", { to: "inertia_devtools_test#plain" });
  this.get("devtools_invalid_json", { to: "inertia_devtools_test#invalidJson" });
  this.post("devtools_create", { to: "inertia_devtools_test#create" });
  this.get("devtools_fragment_redirect", { to: "inertia_devtools_test#fragmentRedirect" });
  this.get("devtools_boom", { to: "inertia_devtools_test#boom" });
  this.get("devtools_nested_share", { to: "inertia_devtools_test#nestedShare" });
  this.get("devtools_collection", { to: "inertia_devtools_test#collection" });
  this.get("devtools_oversized", { to: "inertia_devtools_test#oversized" });
  this.get("devtools_cached", { to: "inertia_devtools_test#cached" });
  this.get("devtools_rescued", { to: "inertia_devtools_test#rescued" });
  this.get("devtools_kinds", { to: "inertia_devtools_test#kinds" });
  this.get("devtools_implicit", { to: "inertia_devtools_implicit#show" });
  this.get("configuration", { to: "inertia_config_test#configuration" });
  this.get("props", { to: "inertia_render_test#props" });
  this.get("html_props", { to: "inertia_render_test#htmlProps" });
  this.get("serializer_props", { to: "inertia_serializer_test#show" });
  this.get("broken_serializer_props", { to: "inertia_serializer_test#broken" });
  this.get("lazy_serializer_props", { to: "inertia_serializer_test#lazy" });
  this.get("nested_serializer_props", { to: "inertia_serializer_test#nested" });
  this.get("ssr_cache_disabled", { to: "inertia_render_test#ssrCacheDisabled" });
  this.get("view_data", { to: "inertia_render_test#viewData" });
  this.get("component", { to: "inertia_render_test#component" });
  this.get("vary_header", { to: "inertia_render_test#varyHeader" });
  this.get("vary_header_with_inertia", { to: "inertia_render_test#varyHeaderWithInertia" });
  this.get("conditional_get", { to: "inertia_render_test#conditionalGet" });
  this.get("conditional_partial", { to: "inertia_render_test#conditionalPartial" });
  this.get("conditional_strong", { to: "inertia_render_test#conditionalStrong" });
  this.get("conditional_last_modified", { to: "inertia_render_test#conditionalLastModified" });
  this.get("conditional_stale", { to: "inertia_render_test#conditionalStale" });
  this.get("share", { to: "inertia_share_test#share" });
  this.get("share_with_inherited", { to: "inertia_child_share_test#shareWithInherited" });
  this.get("empty_test", { to: "inertia_test#emptyTest" });
  this.get("with_different_layout", { to: "inertia_test#withDifferentLayout" });
  this.get("with_inline_layout", { to: "inertia_test#withInlineLayout" });
  this.get("without_layout", { to: "inertia_test#withoutLayout" });
  this.get("redirect_test", { to: "inertia_test#redirectTest" });
  this.get("inertia_request_test", { to: "inertia_test#inertiaRequestTest" });
  this.get("session_loaded_request_test", { to: "inertia_test#sessionLoadedRequestTest" });
  this.get("http_cache_test", { to: "inertia_test#httpCacheTest" });
  this.get("inertia_partial_request_test", { to: "inertia_test#inertiaPartialRequestTest" });
  this.post("redirect_with_responders", { to: "inertia_responders_test#redirectTest" });
  this.post("redirect_test", { to: "inertia_test#redirectTest" });
  this.patch("redirect_test", { to: "inertia_test#redirectTest" });
  this.put("redirect_test", { to: "inertia_test#redirectTest" });
  this.delete("redirect_test", { to: "inertia_test#redirectTest" });
  this.get("my_location", { to: "inertia_test#myLocation" });
  this.get("my_external_location", { to: "inertia_test#myExternalLocation" });
  this.get("external_redirect_test", { to: "inertia_test#externalRedirectTest" });
  this.put("external_redirect_test", { to: "inertia_test#externalRedirectTest" });
  this.patch("external_redirect_test", { to: "inertia_test#externalRedirectTest" });
  this.delete("external_redirect_test", { to: "inertia_test#externalRedirectTest" });
  this.get("external_redirect_with_cookie_test", {
    to: "inertia_test#externalRedirectWithCookieTest",
  });
  this.post("external_redirect_with_inertia_errors_test", {
    to: "inertia_test#externalRedirectWithInertiaErrorsTest",
  });
  this.get("opt_out_external_redirect_test", {
    to: "inertia_conversion_opt_out#externalRedirectTest",
  });
  this.get("same_origin_redirect_test", { to: "inertia_test#sameOriginRedirectTest" });
  this.post("fragment_redirect_test", { to: "inertia_test#fragmentRedirectTest" });
  this.get("full_page_redirect_test", { to: "inertia_test#fullPageRedirectTest" });
  this.get("big_integers_enabled", { to: "inertia_big_integers#enabled" });
  this.get("big_integers_disabled", { to: "inertia_big_integers#disabled" });
  this.get("big_integers_enabled_for_render", { to: "inertia_big_integers#enabledForRender" });
  this.get("full_page_redirect_with_cookie_test", {
    to: "inertia_test#fullPageRedirectWithCookieTest",
  });
  this.get("invalid_full_page_redirect_test", { to: "inertia_test#invalidFullPageRedirectTest" });
  this.get("location_header_test", { to: "inertia_test#locationHeaderTest" });
  this.get("route_level_redirect_test", {
    to: this.redirect("http://external-website.com/some_path"),
  });
  this.get("share_multithreaded", { to: "inertia_multithreaded_share#shareMultithreaded" });
  this.get("share_multithreaded_error", {
    to: "inertia_multithreaded_share#shareMultithreadedError",
  });
  this.get("redirect_with_inertia_errors", { to: "inertia_test#redirectWithInertiaErrors" });
  this.post("redirect_with_inertia_errors", { to: "inertia_test#redirectWithInertiaErrors" });
  this.post("redirect_with_status_and_inertia_errors", {
    to: "inertia_test#redirectWithStatusAndInertiaErrors",
  });
  this.delete("redirect_with_status_and_inertia_errors", {
    to: "inertia_test#redirectWithStatusAndInertiaErrors",
  });
  this.post("redirect_with_inertia_error_object", {
    to: "inertia_test#redirectWithInertiaErrorObject",
  });
  this.post("redirect_with_non_hash_inertia_errors", {
    to: "inertia_test#redirectWithNonHashInertiaErrors",
  });
  this.post("redirect_back_with_inertia_errors", {
    to: "inertia_test#redirectBackWithInertiaErrors",
  });
  this.post("redirect_back_or_to_with_inertia_errors", {
    to: "inertia_test#redirectBackOrToWithInertiaErrors",
  });
  this.get("error_404", { to: "inertia_test#error404" });
  this.get("error_500", { to: "inertia_test#error500" });
  this.get("content_type_test", { to: "inertia_test#contentTypeTest" });
  this.get("lazy_props", { to: "inertia_render_test#lazyProps" });
  this.get("optional_props", { to: "inertia_render_test#optionalProps" });
  this.get("always_props", { to: "inertia_render_test#alwaysProps" });
  this.get("except_props", { to: "inertia_render_test#exceptProps" });
  this.get("merge_props", { to: "inertia_render_test#mergeProps" });
  this.get("deferred_props", { to: "inertia_render_test#deferredProps" });
  this.get("rescued_deferred_props", { to: "inertia_render_test#rescuedDeferredProps" });
  this.get("shared_deferred_props", { to: "inertia_render_test#sharedDeferredProps" });
  this.get("scroll_test", { to: "inertia_render_test#scrollTest" });
  this.get("shared_scroll_test", { to: "inertia_render_test#sharedScrollTest" });
  this.get("deferred_scroll_test", { to: "inertia_render_test#deferredScrollTest" });
  this.get("deferred_scroll_test_custom_group", {
    to: "inertia_render_test#deferredScrollTestCustomGroup",
  });
  this.get("prepend_merge_test", { to: "inertia_render_test#prependMergeTest" });
  this.get("nested_paths_test", { to: "inertia_render_test#nestedPathsTest" });
  this.get("reset_test", { to: "inertia_render_test#resetTest" });
  this.get("once_props", { to: "inertia_render_test#onceProps" });
  this.get("live_props", { to: "inertia_render_test#liveProps" });
  this.get("once_props_with_expires_in", { to: "inertia_render_test#oncePropsWithExpiresIn" });
  this.get("once_props_with_custom_key", { to: "inertia_render_test#oncePropsWithCustomKey" });
  this.get("deferred_once_props", { to: "inertia_render_test#deferredOnceProps" });
  this.get("shared_once_props", { to: "inertia_render_test#sharedOnceProps" });
  this.get("nested_once_props", { to: "inertia_render_test#nestedOnceProps" });
  this.get("multiple_once_props", { to: "inertia_render_test#multipleOnceProps" });
  this.get("once_props_not_fresh", { to: "inertia_render_test#oncePropsNotFresh" });
  this.get("once_props_fresh", { to: "inertia_render_test#oncePropsFresh" });
  this.get("once_props_fresh_and_non_fresh", {
    to: "inertia_render_test#oncePropsFreshAndNonFresh",
  });
  this.get("merge_once_props", { to: "inertia_render_test#mergeOnceProps" });
  this.get("optional_once_props", { to: "inertia_render_test#optionalOnceProps" });
  this.get("optional_cached_props", { to: "inertia_render_test#optionalCachedProps" });
  this.get("cached_props", { to: "inertia_render_test#cachedProps" });
  this.get("cached_deferred_props", { to: "inertia_render_test#cachedDeferredProps" });
  this.get("non_inertiafied", { to: "inertia_test#nonInertiafied" });
  this.get("api_test", { to: "inertia_api_test#index" });
  this.get("api_external_redirect_test", { to: "inertia_api_test#externalRedirect" });
  this.get("deeply_nested_props", { to: "inertia_render_test#deeplyNestedProps" });
  this.get("dotted_props", { to: "inertia_render_test#dottedProps" });
  this.get("dotted_first_props", { to: "inertia_render_test#dottedFirstProps" });
  this.get("instance_props_test", { to: "inertia_rails_mimic#instancePropsTest" });
  this.get("default_render_test", { to: "inertia_rails_mimic#defaultRenderTest" });
  this.get("transformed_default_render_test", { to: "transformed_inertia_rails_mimic#renderTest" });
  this.get("prop_transformer_test", { to: "inertia_prop_transformer#justProps" });
  this.get("prop_transformer_with_meta_test", { to: "inertia_prop_transformer#propsAndMeta" });
  this.get("prop_transformer_no_props_test", { to: "inertia_prop_transformer#noProps" });
  this.get("default_component_test", { to: "inertia_rails_mimic#defaultComponentTest" });
  this.get("default_component_with_props_test", {
    to: "inertia_rails_mimic#defaultComponentWithPropsTest",
  });
  this.get("default_component_with_duplicated_props_test", {
    to: "inertia_rails_mimic#defaultComponentWithDuplicatedPropsTest",
  });
  this.get("provided_props_test", { to: "inertia_rails_mimic#providedPropsTest" });
  this.post("redirect_to_share_test", { to: "inertia_test#redirectToShareTest" });
  this.post("redirect_with_inertia_flash", { to: "inertia_test#redirectWithInertiaFlash" });
  this.get("redirect_with_inertia_flash", { to: "inertia_test#redirectWithInertiaFlash" });
  this.post("redirect_with_inertia_flash_and_errors", {
    to: "inertia_test#redirectWithInertiaFlashAndErrors",
  });
  this.post("double_redirect_with_flash", { to: "inertia_test#doubleRedirectWithFlash" });
  this.get("render_with_inertia_flash_method", { to: "inertia_test#renderWithInertiaFlashMethod" });
  this.get("render_with_inertia_flash_now", { to: "inertia_test#renderWithInertiaFlashNow" });
  this.post("redirect_with_kept_inertia_flash_now", {
    to: "inertia_test#redirectWithKeptInertiaFlashNow",
  });
  this.post("redirect_with_rails_notice", { to: "inertia_test#redirectWithRailsNotice" });
  this.post("redirect_with_rails_alert", { to: "inertia_test#redirectWithRailsAlert" });
  this.post("redirect_with_mixed_flash", { to: "inertia_test#redirectWithMixedFlash" });
  this.post("redirect_with_non_allowlisted_key", {
    to: "inertia_test#redirectWithNonAllowlistedKey",
  });
  this.post("redirect_with_flash_inertia_hash", {
    to: "inertia_test#redirectWithFlashInertiaHash",
  });
  this.get("merge_shared", { to: "inertia_merge_shared#mergeShared" });
  this.get("deep_merge_shared", { to: "inertia_merge_shared#deepMergeShared" });
  this.get("shallow_merge_shared", { to: "inertia_merge_shared#shallowMergeShared" });
  this.get("merge_instance_props", { to: "inertia_merge_instance_props#mergeInstanceProps" });
  this.get("lamda_shared_props", { to: "inertia_lambda_shared_props#lamdaSharedProps" });
  this.get("initialize_session", { to: "inertia_session_continuity_test#initializeSession" });
  this.post("submit_form_to_test_csrf", {
    to: "inertia_session_continuity_test#submitFormToTestCsrf",
  });
  this.delete("clear_session", { to: "inertia_session_continuity_test#clearSession" });
  this.get("header_only_csrf_test", { to: "inertia_header_only_csrf#requestTest" });
  this.get("legacy_token_csrf_test", { to: "inertia_legacy_token_csrf#requestTest" });
  this.get("conditional_share_index", { to: "inertia_conditional_sharing#index" });
  this.get("conditional_share_show", { to: "inertia_conditional_sharing#show" });
  this.get("conditional_share_edit", { to: "inertia_conditional_sharing#edit" });
  this.get("conditional_share_show_with_a_problem", {
    to: "inertia_conditional_sharing#showWithAProblem",
  });
  this.get("encrypt_history_default_config", { to: "inertia_encrypt_history#defaultConfig" });
  this.get("encrypt_history_encrypt_history", { to: "inertia_encrypt_history#encryptHistory" });
  this.get("encrypt_history_override_config", { to: "inertia_encrypt_history#overrideConfig" });
  this.get("encrypt_history_clear_history", { to: "inertia_encrypt_history#clearHistory" });
  this.post("encrypt_history_clear_history_after_redirect", {
    to: "inertia_encrypt_history#clearHistoryAfterRedirect",
  });
  this.delete("encrypt_history_clear_history_after_see_other_redirect", {
    to: "inertia_encrypt_history#clearHistoryAfterSeeOtherRedirect",
  });
  this.get("encrypt_history_preserve_fragment", { to: "inertia_encrypt_history#preserveFragment" });
  this.post("encrypt_history_preserve_fragment_after_redirect", {
    to: "inertia_encrypt_history#preserveFragmentAfterRedirect",
  });
  this.get("basic_meta", { to: "inertia_meta#basic" });
  this.get("multiple_title_tags_meta", { to: "inertia_meta#multipleTitleTags" });
  this.get("from_before_filter_meta", { to: "inertia_meta#fromBeforeFilter" });
  this.get("with_duplicate_head_keys_meta", { to: "inertia_meta#withDuplicateHeadKeys" });
  this.get("override_tags_from_module_meta", { to: "inertia_meta#overrideTagsFromModule" });
  this.get("auto_dedup_meta", { to: "inertia_meta#autoDedup" });
  this.get("allowed_duplicates_meta", { to: "inertia_meta#allowedDuplicates" });
  this.get("cleared_meta", { to: "inertia_meta#clearedMeta" });
  this.get("meta_with_default_render", { to: "inertia_meta#metaWithDefaultRender" });
  this.get("server_head_meta", { to: "inertia_server_head#basic" });
  this.get("server_head_empty_meta", { to: "inertia_server_head#empty" });
  this.get("server_head_collision_meta", { to: "inertia_server_head#collision" });
  this.get("server_head_collision_without_meta", {
    to: "inertia_server_head#collisionWithoutMeta",
  });
  this.get("server_head_collision_deferred_meta", { to: "inertia_server_head#collisionDeferred" });
  this.get("server_head_transformed_collision_meta", {
    to: "inertia_server_head_transformed#collision",
  });
  this.get("server_head_custom_meta", { to: "inertia_server_head_custom#basic" });
  this.get("server_head_ssr_meta", { to: "inertia_server_head_ssr#basic" });
  this.get("title_template_meta", { to: "inertia_meta_title_template#withTitle" });
  this.get("title_template_default_meta", { to: "inertia_meta_title_template#defaultTitle" });
  this.get("title_template_invalid_meta", { to: "inertia_meta_title_template_invalid#basic" });
  this.get("server_head_title_template_meta", { to: "inertia_server_head_title_template#basic" });
  this.get("server_head_title_template_default_meta", {
    to: "inertia_server_head_title_template#defaultTitle",
  });
  this.post("precognition_basic", { to: "inertia_precognition_test#basic" });
  this.post("precognition_non_bang", { to: "inertia_precognition_test#nonBang" });
  this.post("precognition_with_before_action", {
    to: "inertia_precognition_test#withBeforeAction",
  });
  this.post("precognition_without", { to: "inertia_precognition_test#withoutPrecognition" });
  this.post("precognition_with_custom_validator", {
    to: "inertia_precognition_test#withCustomValidator",
  });
  this.post("precognition_with_string_keyed_errors", {
    to: "inertia_precognition_test#withStringKeyedErrors",
  });
  this.post("precognition_with_module_level", { to: "inertia_precognition_test#withModuleLevel" });
  this.post("precognition_double_bang", { to: "inertia_precognition_test#doubleBang" });
  this.post("precognition_double_non_bang", { to: "inertia_precognition_test#doubleNonBang" });
  this.post("precognition_double_module_level", {
    to: "inertia_precognition_test#doubleModuleLevel",
  });
  this.post("precognition_mixed_non_bang_then_bang", {
    to: "inertia_precognition_test#mixedNonBangThenBang",
  });
  this.post("precognition_mixed_bang_then_module_level", {
    to: "inertia_precognition_test#mixedBangThenModuleLevel",
  });
  this.post("precognition_with_rescue_from", { to: "inertia_precognition_rescue_test#basic" });

  this.inertia({ inertia_route: "TestComponent" });
  this.inertia({ inertia_route_with_defaults: "TestComponent", defaults: { category: "static" } });
  this.inertia({ inertia_multi_route_a: "MultiA", inertia_multi_route_b: "MultiB" });
  this.inertia({ inertia_route_with_props: "TestComponent", props: { title: "Static Page" } });
  this.inertia("inertia_route_with_default_component");
  this.scope("scoped", { as: "scoped" }, () => {
    this.inertia({ inertia_route: "TestComponent" });
  });
  this.namespace("namespaced", () => {
    this.inertia({ inertia_route: "TestComponent" });
  });
  this.resources("items", () => {
    this.inertia({ inertia_route: "TestComponent", on: "member" });
    this.inertia("inertia_route_with_default_component");
    this.inertia("inertia_route_with_default_component_on_member", { on: "member" });
    this.inertia("inertia_route_with_default_component_on_collection", { on: "collection" });
    this.scope("scoped", { as: "scoped" }, () => {
      this.inertia("inertia_route_with_default_component");
    });
  });
});
