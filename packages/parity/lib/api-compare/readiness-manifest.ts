import * as path from "path";
import type {
  GemEntity,
  RailsEntity,
  RailsManifest,
  RailsMethod,
} from "@blazetrails/app-parity/readiness";
import { scopeMatches, type UnportedFile } from "../unported-files/index.js";
import type { ApiManifest, ClassInfo, MethodInfo } from "../types.js";
import { dedupeRubyMethodInto, rubyLevelKey, type SeenRubyMethod } from "./compare.js";

export interface Comparison {
  scopedTo: string | null;
  results: {
    package: string;
    totalMethods: number;
    missing: number;
    excludedFiles: string[];
    files: {
      rubyFile: string;
      missingMethods: { level?: "class" | "instance"; rubyName: string }[];
      unportedOwners?: { level?: "class" | "instance"; rubyName: string; rubyModule: string }[];
    }[];
  }[];
}

const BOOT_INCLUDES: Readonly<Record<string, readonly string[]>> = {
  "ActiveRecord::Base": ["ActiveStorage::Attached::Model", "ActionText::Attribute"],
  "ActionView::Base": ["ActionDispatch::Routing::UrlFor", "ActionText::ContentHelper"],
  "ActionController::Base": ["ActionDispatch::Routing::UrlFor"],
  "ActionMailer::Base": ["ActionDispatch::Routing::UrlFor"],
  "ActionDispatch::IntegrationTest": ["ActionDispatch::Integration::Session"],
};

/**
 * Rails' methods, each with its `file:line` and whether trails has ported it, which the comparison
 * knows per file, seat and name, and per owner where the TS file
 * shows it. `skipped` is a name it skips. `BOOT_INCLUDES` is what a class body does not show: vendor/rails/v8.1.4.1/activestorage/lib/active_storage/engine.rb:176,
 * vendor/rails/v8.1.4.1/actiontext/lib/action_text/engine.rb:31 and :63,
 * vendor/rails/v8.1.4.1/actionpack/lib/abstract_controller/railties/routes_helpers.rb:18 and
 * vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/testing/integration.rb:443.
 */
export function buildRailsManifest(
  ruby: Pick<ApiManifest, "packages">,
  comparison: Pick<Comparison, "results">,
  libPaths: Readonly<Record<string, string>>,
  root: string,
  source = "vendor/rails/",
): RailsManifest {
  const entities: Record<string, RailsEntity> = {};
  let version = "";
  for (const [pkg, { classes, modules }] of Object.entries(ruby.packages)) {
    const dir = path.relative(root, libPaths[pkg] ?? root);
    const compared = comparison.results.find((r) => r.package === pkg);
    if (!dir.startsWith(source) || compared === undefined) continue;
    version = dir.slice(source.length).split("/")[0];
    const methodsOf = (fqn: string, info: ClassInfo, list: readonly MethodInfo[]) => {
      const found: Record<string, RailsMethod> = {};
      for (const method of list) {
        const file = method.file ?? info.file ?? "";
        const seen = new Map<string, SeenRubyMethod>();
        dedupeRubyMethodInto(seen, method, fqn, file, list !== info.instanceMethods, pkg);
        const [key] = seen.keys();
        const row = compared.files.find((f) => f.rubyFile === file);
        const rows = row?.missingMethods;
        const lacking = row?.unportedOwners?.filter((o) => o.rubyModule === fqn) ?? [];
        const isMissing =
          compared.excludedFiles.includes(file) ||
          rows
            ?.concat(lacking)
            .some((m) => rubyLevelKey(m.level ?? "instance", m.rubyName) === key);
        const status = isMissing ? "unported" : key && rows ? "ported" : "skipped";
        const at = `${path.posix.normalize(`${dir}/${file}`)}:${method.line ?? 1}`;
        found[method.name] ??= [at, status];
      }
      return found;
    };
    for (const [fqn, info] of [...Object.entries(classes), ...Object.entries(modules)]) {
      const empty = { extends: [], instance: {}, class: {}, included: {} };
      const entity = (entities[fqn] ??= { includes: [...(BOOT_INCLUDES[fqn] ?? [])], ...empty });
      entity.superclass ??= info.superclass ?? undefined;
      const booted = (info.bootMixins ?? []).flatMap((m) => m.names);
      entity.includes = [...entity.includes, ...info.includes, ...(info.prepends ?? []), ...booted];
      entity.extends = [...entity.extends, ...info.extends];
      const isHooked = info.classMethods.some((m) => !m.included && m.name === "included");
      const extended = isHooked ? (modules[`${fqn}::ClassMethods`]?.instanceMethods ?? []) : [];
      const included = [...info.classMethods.filter((m) => m.included), ...extended];
      const own = info.classMethods.filter((m) => !m.included);
      entity.instance = { ...methodsOf(fqn, info, info.instanceMethods), ...entity.instance };
      entity.class = { ...methodsOf(fqn, info, own), ...entity.class };
      entity.included = { ...methodsOf(fqn, info, included), ...entity.included };
    }
  }
  return { version, entities };
}

const CONFIGURED_SUPERCLASSES: Readonly<Record<string, string>> = {
  DeviseController: "ApplicationController",
  "Devise::Mailer": "ActionMailer::Base",
  "InertiaRails::StaticController": "::ApplicationController",
  "InertiaRails::Devtools::EntriesController": "ActionController::API",
};

type LoadHook = readonly [host: string, kind: "includes" | "extends" | "instance", ...string[]];

const CONTROLLERS = ["ActionController::Base", "ActionController::API"];
const inControllers = (...modules: string[]): LoadHook[] =>
  CONTROLLERS.map((host) => [host, "includes", ...modules]);

const LOAD_HOOKS: Readonly<Record<string, readonly LoadHook[]>> = {
  devise: [
    ...inControllers("Devise::Controllers::Helpers", "Devise::Controllers::UrlHelpers"),
    ...inControllers("Devise::OmniAuth::UrlHelpers"),
    ["ActionView::Base", "includes", "Devise::Controllers::UrlHelpers"],
    ["ActionView::Base", "includes", "Devise::OmniAuth::UrlHelpers"],
    ["ActionView::Base", "instance", "warden", "signed_in?", "devise_controller?"],
    ["ActiveRecord::Base", "extends", "Devise::Models"],
  ],
  "devise-i18n": [["ActionView::Base", "includes", "DeviseI18n::ViewHelpers"]],
  "devise-security": inControllers("DeviseSecurity::Controllers::Helpers"),
  "devise-webauthn": [
    ...inControllers("Devise::Webauthn::UrlHelpers"),
    ["ActionView::Base", "includes", "Devise::Webauthn::UrlHelpers"],
    ["ActionView::Base", "includes", "Devise::Webauthn::CredentialsHelper"],
  ],
  devise_invitable: inControllers("DeviseInvitable::Controllers::Helpers"),
  flipper: [
    ["ActiveRecord::Base", "includes", "Flipper::Model::ActiveRecord"],
    ["ActiveSupport::TestCase", "includes", "Flipper::TestHelp"],
  ],
  geared_pagination: [["ActionController::Base", "includes", "GearedPagination::Controller"]],
  globalid: [
    ["ActiveRecord::Base", "includes", "GlobalID::Identification"],
    ["ActiveRecord::FixtureSet", "extends", "GlobalID::FixtureSet"],
  ],
  inertia_rails: [
    ["ActiveRecord::Base", "includes", "InertiaRails::LiveBroadcastable"],
    ["ActionController::Base", "includes", "InertiaRails::Controller"],
    ["ActionView::Base", "includes", "InertiaRails::Helper"],
    ["ActionDispatch::IntegrationTest", "includes", "InertiaRails::Minitest::Helpers"],
    ["ActionDispatch::Flash::FlashHash", "includes", "InertiaRails::FlashExtension"],
    ["ActionDispatch::Flash::FlashNow", "includes", "InertiaRails::FlashExtension"],
    ["ActionDispatch::Request", "includes", "InertiaRails::InertiaRequest"],
    ["ActionDispatch::Routing::Mapper", "includes", "InertiaRails::InertiaMapper"],
    ["ActionDispatch::DebugExceptions", "includes", "InertiaRails::InertiaDebugExceptions"],
  ],
  jbuilder: [
    ["ActionController::API", "includes", "ActionController::Helpers"],
    ["ActionController::API", "includes", "ActionController::ImplicitRender"],
  ],
  kaminari: [
    ["ActionView::Base", "includes", "Kaminari::Helpers::HelperMethods"],
    ["ActiveRecord::Base", "includes", "Kaminari::ActiveRecordExtension"],
    [
      "ActionView::LogSubscriber",
      "includes",
      "Kaminari::ActionViewExtension::LogSubscriberSilencer",
    ],
  ],
  kredis: [
    ["ActiveRecord::Base", "includes", "Kredis::Attributes"],
    ["ActiveModel::Model", "includes", "Kredis::Attributes"],
  ],
  lexxy: [
    ["ActiveStorage::Blob", "includes", "ActiveStorage::BlobWithPreviewUrl"],
    ["ActionText::TagHelper", "includes", "Lexxy::TagHelper"],
    ["ActionView::Helpers::FormHelper", "includes", "Lexxy::FormHelper"],
    ["ActionView::Helpers::FormBuilder", "includes", "Lexxy::FormBuilder"],
    ["ActionView::Helpers::Tags::ActionText", "includes", "Lexxy::ActionTextTag"],
  ],
  lograge: [
    [
      "ActionCable::Connection::Base",
      "includes",
      "Lograge::ActionCable::ConnectionInstrumentation",
    ],
    ["ActionCable::Channel::Base", "includes", "Lograge::ActionCable::ChannelInstrumentation"],
  ],
  orm_adapter: [["ActiveRecord::Base", "extends", "OrmAdapter::ToAdapter"]],
  paper_trail: [
    ...inControllers("PaperTrail::Rails::Controller"),
    ["ActiveRecord::Base", "includes", "PaperTrail::Model"],
  ],
  "rails-controller-testing": [
    ...["ActionController::TestCase", "ActionDispatch::IntegrationTest"].map((host): LoadHook => [
      host,
      "includes",
      "Rails::Controller::Testing::TestProcess",
    ]),
    ...[
      "ActionController::TestCase",
      "ActionDispatch::IntegrationTest",
      "ActionView::TestCase",
    ].map((host): LoadHook => [host, "includes", "Rails::Controller::Testing::TemplateAssertions"]),
    ["ActionDispatch::IntegrationTest", "includes", "Rails::Controller::Testing::Integration"],
  ],
  responders: [
    ...inControllers("ActionController::RespondWith"),
    ["ActionController::Base", "extends", "Responders::ControllerMethod"],
  ],
  solid_queue: [
    ["ActiveJob::Base", "includes", "ActiveJob::ConcurrencyControls", "ActiveJob::BatchId"],
  ],
  strong_migrations: [
    ["ActiveRecord::Migration", "includes", "StrongMigrations::Migration"],
    ["ActiveRecord::MigrationContext", "includes", "StrongMigrations::MigrationContext"],
    ["ActiveRecord::Migrator", "includes", "StrongMigrations::Migrator"],
    ["ActiveRecord::SchemaDumper", "includes", "StrongMigrations::SchemaDumper"],
  ],
  "turbo-rails": [
    ["ActionController::Base", "includes", "Turbo::Streams::TurboStreamsTagBuilder"],
    ["ActionController::Base", "includes", "Turbo::Frames::FrameRequest"],
    ["ActionController::Base", "includes", "Turbo::Native::Navigation"],
    ...inControllers("Turbo::RequestIdTracking"),
    ["ActionView::Base", "includes", "Turbo::DriveHelper", "Turbo::FramesHelper"],
    ["ActionView::Base", "includes", "Turbo::IncludesHelper", "Turbo::StreamsHelper"],
    ["ActionView::Base", "includes", "Turbo::Streams::ActionHelper"],
    ["ActionView::Base", "instance", "turbo_frame_request?", "turbo_frame_request_id"],
    ["ActionView::Base", "instance", "hotwire_native_app?", "turbo_native_app?"],
    ["ActiveRecord::Base", "includes", "Turbo::Broadcastable"],
    ["ActiveSupport::TestCase", "includes", "Turbo::TestAssertions"],
    ["ActiveSupport::TestCase", "includes", "Turbo::Broadcastable::TestHelper"],
    [
      "ActionDispatch::IntegrationTest",
      "includes",
      "Turbo::TestAssertions::IntegrationTestAssertions",
    ],
    ["ActionDispatch::SystemTestCase", "includes", "Turbo::SystemTestHelper"],
  ],
  vite_rails: [["ActionView::Base", "includes", "ViteRails::TagHelpers"]],
};

/**
 * The public classes and modules of each gem that the units of `gems` port, with the names of their methods.
 * `CONFIGURED_SUPERCLASSES` is what a gem reads from its configuration, as the gem sets it:
 * vendor/devise/v5.0.4/lib/devise.rb:243 and :249, vendor/inertia_rails/v3.24.0/lib/inertia_rails/configuration.rb:59
 * and vendor/inertia_rails/v3.24.0/lib/inertia_rails/devtools/config.rb:15.
 * `LOAD_HOOKS` is what a gem adds to a Rails class in an `ActiveSupport.on_load` block, an initializer or a file it requires; `helper` and `helper_method` add to
 * `ActionView::Base`:
 * vendor/devise/v5.0.4/lib/devise.rb:468 and :473, called at vendor/devise/v5.0.4/lib/devise/rails.rb:23 and :35,
 * vendor/devise/v5.0.4/lib/devise/controllers/helpers.rb:13, vendor/devise/v5.0.4/lib/devise/orm/active_record.rb:5,
 * vendor/devise-i18n/v1.16.1/lib/devise-i18n/railtie.rb:9, vendor/devise-security/v0.18.0/lib/devise-security/rails.rb:5,
 * vendor/devise-webauthn/v0.6.0/lib/devise/webauthn/engine.rb:30 and :36,
 * vendor/devise_invitable/v3.1.0/lib/devise_invitable/rails.rb:14, vendor/flipper/v1.5.1/lib/flipper/engine.rb:34,
 * vendor/flipper/v1.5.1/lib/flipper/test_help.rb:91, vendor/geared_pagination/v1.2.0/lib/geared_pagination/engine.rb:6,
 * vendor/globalid/v1.3.0/lib/global_id/railtie.rb:35 and :40,
 * vendor/inertia_rails/v3.24.0/lib/inertia_rails/engine.rb:26, :32, :61, :62, :67, :72 and :84,
 * vendor/inertia_rails/v3.24.0/lib/inertia_rails/controller.rb:8,
 * vendor/inertia_rails/v3.24.0/lib/inertia_rails/minitest.rb:129, vendor/jbuilder/v2.15.0/lib/jbuilder/railtie.rb:20,
 * vendor/kaminari/v1.3.3/kaminari-actionview/lib/kaminari/actionview.rb:6,
 * vendor/kaminari/v1.3.3/kaminari-activerecord/lib/kaminari/activerecord.rb:6, vendor/kredis/v1.8.0/lib/kredis/railtie.rb:28 and :31,
 * vendor/lexxy/v0.9.24/lib/lexxy/engine.rb:29 and :65,
 * vendor/kaminari/v1.3.3/kaminari-actionview/lib/kaminari/actionview/action_view_extension.rb:23,
 * vendor/lograge/v0.16.0/lib/lograge/rails_ext/action_cable/connection/base.rb:21,
 * vendor/lograge/v0.16.0/lib/lograge/rails_ext/action_cable/channel/base.rb:25, vendor/orm_adapter/v0.5.0/lib/orm_adapter/adapters/active_record.rb:79,
 * vendor/paper-trail/v17.0.1/lib/paper_trail/frameworks/rails/railtie.rb:17 and :25,
 * vendor/rails-controller-testing/v1.0.5/lib/rails/controller/testing.rb:10, :15 and :21,
 * vendor/responders/v3.2.1/lib/responders.rb:38, vendor/responders/v3.2.1/lib/responders/controller_method.rb:40,
 * vendor/solid_queue/v1.7.2/lib/solid_queue/engine.rb:42, vendor/strong-migrations/v3.0.0/lib/strong_migrations.rb:97,
 * vendor/turbo-rails/v2.0.23/lib/turbo/engine.rb:56, :63, :69, :95, :104, :112 and :134,
 * vendor/turbo-rails/v2.0.23/app/controllers/turbo/frames/frame_request.rb:27,
 * vendor/turbo-rails/v2.0.23/app/controllers/turbo/native/navigation.rb:10 and
 * vendor/vite_ruby/v3.11.1/vite_rails/lib/vite_rails/engine.rb:15.
 */
export function gemEntities(
  { packages }: Pick<ApiManifest, "packages">,
  gems: Readonly<Record<string, string>>,
): NonNullable<RailsManifest["gemEntities"]> {
  const found: ReturnType<typeof gemEntities> = {};
  for (const [unit, { classes, modules }] of Object.entries(packages)) {
    if (!Object.hasOwn(gems, unit)) continue;
    const all = [...Object.entries(classes), ...Object.entries(modules)];
    const hidden = new Set(
      all.flatMap(([fqn, info]) => (info.privateConstants ?? []).map((name) => `${fqn}::${name}`)),
    );
    const entities = (found[gems[unit]] ??= {});
    for (const [fqn, info] of all) {
      if (hidden.has(fqn)) continue;
      const namesOf = (methods: readonly MethodInfo[]) => [...new Set(methods.map((m) => m.name))];
      const isHooked = info.classMethods.some((m) => !m.included && m.name === "included");
      const extended = isHooked ? (modules[`${fqn}::ClassMethods`]?.instanceMethods ?? []) : [];
      const included = [...info.classMethods.filter((m) => m.included), ...extended];
      const booted = (info.bootMixins ?? []).flatMap((m) => m.names);
      const entity: GemEntity = {
        superclass: CONFIGURED_SUPERCLASSES[fqn] ?? info.superclass ?? undefined,
        includes: [...info.includes, ...(info.prepends ?? []), ...booted],
        extends: info.extends,
        instance: namesOf(info.instanceMethods),
        class: namesOf(info.classMethods.filter((m) => !m.included)),
        included: namesOf(included),
        scopes: namesOf(info.classMethods.filter((m) => m.notes === "scope")),
      };
      const known = entities[fqn];
      entities[fqn] = known ? mergeEntities(known, entity) : entity;
    }
  }
  for (const [gem, entities] of Object.entries(found)) {
    for (const [host, kind, ...names] of Object.hasOwn(LOAD_HOOKS, gem) ? LOAD_HOOKS[gem] : []) {
      const hooked: GemEntity = {
        ...{ includes: [], extends: [], instance: [], class: [], included: [], scopes: [] },
        [kind]: names,
      };
      const known = Object.hasOwn(entities, host) ? entities[host] : undefined;
      entities[host] = known ? mergeEntities(known, hooked) : hooked;
    }
  }
  return found;
}

function mergeEntities(known: GemEntity, other: GemEntity): GemEntity {
  const merged = { ...known, superclass: known.superclass ?? other.superclass };
  for (const key of ["includes", "extends", "instance", "class", "included", "scopes"] as const) {
    merged[key] = [...new Set([...known[key], ...other[key]])];
  }
  return merged;
}

/** Each gem's `parity:api` totals over the units of `gems` that port it, and the source files its register leaves out. */
export function gemScores(
  { results }: Pick<Comparison, "results">,
  gems: Readonly<Record<string, string>>,
  unported: readonly UnportedFile[],
): NonNullable<RailsManifest["gems"]> {
  const scores: ReturnType<typeof gemScores> = {};
  for (const { package: unit, totalMethods, missing } of results) {
    if (!Object.hasOwn(gems, unit)) continue;
    const score = (scores[gems[unit]] ??= { total: 0, missing: 0, excluded: [] });
    score.total += totalMethods;
    score.missing += missing;
    for (const { pattern: file, package: scope, reason } of unported) {
      const isOwn = file && scope && scopeMatches(scope, unit);
      const isListed = score.excluded.some((row) => row.file === file);
      if (isOwn && !isListed) score.excluded.push({ file, reason });
    }
  }
  return scores;
}
