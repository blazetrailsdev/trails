import { RuleTester } from "eslint";
import rule from "./inlined-from-placement.mjs";
import { SOURCES } from "../../../vendor/sources.ts";
import { activeVersion } from "../lib/vendored-sources.ts";

const SOLID_CACHE = `solid_cache/${activeVersion(SOURCES.find((s) => s.name === "solid_cache"))}`;
const RAILS = `rails/${activeVersion(SOURCES.find((s) => s.name === "rails"))}`;

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    parser: (await import("typescript-eslint")).parser,
  },
});

const API = `ActiveModel::API#initialize ${RAILS}/activemodel/lib/active_model/api.rb:80-84`;
const NEW = `ActiveRecord::Inheritance::ClassMethods#new ${RAILS}/activerecord/lib/active_record/inheritance.rb:56-78`;
const BASE = "/repo/packages/activerecord/lib/base.ts";

const CONTENT_TAG = `ActionView::Helpers::ActiveModelInstanceTag#content_tag ${RAILS}/actionview/lib/action_view/helpers/active_model_helper.rb:20-22`;
const TAGS_BASE = "/repo/packages/actionview/lib/helpers/tags/base.ts";
const onMethod = (name, ...tags) =>
  `class Base {\n  /**\n${tags.map((tag) => `   * @inlinedFrom ${tag}\n`).join("")}   */\n  ${name}() {}\n}\n`;

const onConstructor = (...tags) =>
  `class Base {\n  /**\n${tags.map((tag) => `   * @inlinedFrom ${tag}\n`).join("")}   */\n  constructor() {}\n}\n`;

const onStaticNew = (ctor, ...tags) =>
  `class Base {\n  ${ctor}constructor() {}\n  /**\n${tags.map((tag) => `   * @inlinedFrom ${tag}\n`).join("")}   */\n  static async new() {}\n}\n`;

tester.run("inlined-from-placement", rule, {
  valid: [
    { code: onStaticNew("protected ", NEW, API), filename: BASE },
    { code: onStaticNew("private ", API), filename: BASE },
    { code: onMethod("contentTag", CONTENT_TAG), filename: TAGS_BASE },
    {
      code: onMethod(
        "isValid",
        `ActiveModel::Validations#valid? ${RAILS}/activemodel/lib/active_model/validations.rb:1-2`,
      ),
      filename: TAGS_BASE,
    },
    {
      code: onMethod(
        "setupBang",
        `SolidCache::Store::Connections#setup! ${SOLID_CACHE}/lib/solid_cache/store/connections.rb:42-44`,
      ),
      filename: "/repo/packages/solid-cache/lib/store.ts",
    },
    { code: onConstructor(API), filename: BASE },
    { code: onConstructor(NEW, API), filename: BASE },
    {
      code: `class Base {\n  /** @inlinedFrom ${API} */\n  private constructor(attributes: unknown);\n  constructor(attributes?: unknown) {}\n}\n`,
      filename: BASE,
    },
    { code: `/** Reads what @inlinedFrom names. */\nfunction inlinedFromTags() {}\n` },
    {
      code: onConstructor(
        `ActiveRecord::Core#initialize ${RAILS}/activerecord/lib/active_record/core.rb:471-482`,
      ),
      filename: "/repo/packages/activemodel/lib/core.ts",
    },
    {
      code: onConstructor(
        `ActionController::Metal#initialize ${RAILS}/actionpack/lib/action_controller/metal.rb:210-222`,
      ),
      filename: "/repo/packages/actionpack/lib/metal.ts",
    },
  ],
  invalid: [
    { code: onStaticNew("", API), filename: BASE, errors: [{ messageId: "notConstructor" }] },
    {
      code: onStaticNew("protected ", CONTENT_TAG),
      filename: BASE,
      errors: [{ messageId: "notOnList" }],
    },
    {
      code: `class Base {\n  /** @inlinedFrom ${CONTENT_TAG} */\n  static contentTag() {}\n}\n`,
      filename: TAGS_BASE,
      errors: [{ messageId: "notConstructor" }],
    },
    {
      code: onMethod("tag", CONTENT_TAG),
      filename: TAGS_BASE,
      errors: [{ messageId: "notThisMethod" }],
    },
    {
      code: onMethod(
        "contentTag",
        `ActionView::Helpers::ActiveModelInstanceTag#content_tag ${RAILS}/actionview/lib/action_view/helpers/tags/base.rb:20-22`,
      ),
      filename: TAGS_BASE,
      errors: [{ messageId: "redundant" }],
    },
    {
      code: `class Base {\n  /** @inlinedFrom ${API} */\n  initialize() {}\n}\n`,
      errors: [{ messageId: "notConstructor" }],
    },
    {
      code: `/** @inlinedFrom ${API} */\nexport function initialize() {}\n`,
      errors: [{ messageId: "notConstructor" }],
    },
    {
      code: `/** @inlinedFrom ${API} */\nclass Base {\n  constructor() {}\n}\n`,
      errors: [{ messageId: "notConstructor" }],
    },
    {
      code: onConstructor(
        `ActiveModel::API#assign_attributes ${RAILS}/activemodel/lib/active_model/api.rb:80-84`,
      ),
      filename: BASE,
      errors: [{ messageId: "notOnList" }],
    },
    {
      code: onConstructor(
        `ActiveSupport::TimeZone#new ${RAILS}/activesupport/lib/active_support/values/time_zone.rb:216-218`,
      ),
      filename: BASE,
      errors: [{ messageId: "notOnList" }],
    },
    {
      code: onConstructor(
        `ActiveSupport::TimeZone.new ${RAILS}/activesupport/lib/active_support/values/time_zone.rb:216-218`,
      ),
      filename: BASE,
      errors: [{ messageId: "notOnList" }],
    },
    {
      code: onConstructor("ActiveModel::API#initialize"),
      filename: BASE,
      errors: [{ messageId: "malformedCitation" }],
    },
    {
      code: onConstructor(
        "ActiveModel::API#initialize vendor/rails/v8.1.4.1/activemodel/lib/active_model/api.rb:80-84",
      ),
      filename: BASE,
      errors: [{ messageId: "malformedCitation" }],
    },
    {
      code: onConstructor(
        `ActiveModel::API#initialize ${RAILS}/activemodel/lib/active_model/api.rb:80`,
      ),
      filename: BASE,
      errors: [{ messageId: "malformedCitation" }],
    },
    {
      code: onConstructor(`${API} — assigns the attributes`),
      filename: BASE,
      errors: [{ messageId: "trailingProse" }],
    },
    {
      code: onConstructor(API),
      filename: "/repo/packages/activemodel/lib/api.ts",
      errors: [{ messageId: "redundant" }],
    },
    {
      code: onConstructor(
        `ActionController::Metal#initialize ${RAILS}/actionpack/lib/action_controller/metal.rb:210-222`,
      ),
      filename: "/repo/packages/actionpack/lib/action-controller/metal.ts",
      errors: [{ messageId: "redundant" }],
    },
    {
      code: onConstructor(NEW, "ActiveModel::API.new"),
      filename: BASE,
      errors: [{ messageId: "notOnList" }],
    },
  ],
});
