# `method_missing` definers

Per-class trails status of every Rails file that defines `method_missing` /
`respond_to_missing?`, decided under `docs/porting/dispatch.md` § "Ruby protocol methods
with a different JS mechanism", whose cross-table rules apply to every row.
Class-specific rules live in the owning package's `CLAUDE.md`, under
"`method_missing` definers in this package".

| Rails file (`method_missing` / `respond_to_missing?`) | trails status         |
| ----------------------------------------------------- | --------------------- |
| `active_model/attribute_methods.rb`                   | named method, no trap |
| `active_record/attribute_methods.rb`                  | records: not a Proxy  |
| `connection_adapters/abstract/connection_pool.rb`     | Proxy (proto chain)   |
| `active_record/dynamic_matchers.rb`                   | Proxy (class chain)   |
| `migration/command_recorder.rb`                       | Proxy (proto chain)   |
| `migration/default_strategy.rb`                       | typed forwarders      |
| `active_record/migration.rb`                          | typed forwarders      |
| `relation/delegation.rb`                              | Proxy (proto chain)   |
| `active_record/test_fixtures.rb`                      | Proxy (proto chain)   |
| `active_support/array_inquirer.rb`                    | Proxy (proto chain)   |
| `active_support/broadcast_logger.rb`                  | Proxy (proto chain)   |
| `core_ext/module/delegation.rb`                       | nothing (no file)     |
| `active_support/current_attributes.rb`                | nothing               |
| `active_support/delegation.rb`                        | Proxy (proto chain)   |
| `deprecation/proxy_wrappers.rb`                       | Proxy (proto chain)   |
| `active_support/duration.rb`                          | named method, no trap |
| `log_subscriber/test_helper.rb`                       | typed forwarders      |
| `multibyte/chars.rb`                                  | Proxy (proto chain)   |
| `active_support/option_merger.rb`                     | Proxy (proto chain)   |
| `active_support/ordered_options.rb`                   | Proxy (proto chain)   |
| `active_support/string_inquirer.rb`                   | Proxy (proto chain)   |
| `active_support/time_with_zone.rb`                    | Proxy (proto chain)   |
| `action_mailer/base.rb`                               | Proxy (class chain)   |
| `rails/railtie.rb`                                    | Proxy (class chain)   |
| `rails/engine/lazy_route_set.rb`                      | Proxy (module chain)  |
| `rails/railtie/configuration.rb`                      | Proxy                 |
| `abstract_controller/collector.rb`                    | Proxy (proto chain)   |
| `action_dispatch/system_test_case.rb`                 | Proxy (proto chain)   |
| `action_controller/metal/mime_responds.rb`            | Proxy (proto chain)   |
| `action_dispatch/http/mime_type.rb`                   | Proxy (proto chain)   |
| `action_dispatch/testing/assertions/routing.rb`       | Proxy (proto chain)   |
| `action_dispatch/testing/integration.rb`              | Proxy (proto chain)   |
| `action_view/test_case.rb`                            | Proxy (proto chain)   |
| `thor/core_ext/hash_with_indifferent_access.rb`       | Proxy (proto chain)   |
| `hashie/mash.rb`                                      | Proxy (proto chain)   |
| `rack/multipart/uploaded_file.rb`                     | Proxy                 |
| `rack/body_proxy.rb`                                  | Proxy (proto chain)   |
| `rake/task_arguments.rb`                              | Proxy (proto chain)   |
| `action_dispatch/routing/routes_proxy.rb`             | Proxy (proto chain)   |
| `builder/xmlbase.rb`                                  | Proxy (proto chain)   |
| `jbuilder.rb`                                         | Proxy (proto chain)   |
| `jbuilder/jbuilder_template.rb`                       | Proxy (proto chain)   |
| `helpers/atom_feed_helper.rb`                         | Proxy (proto chain)   |
| `mini_magick/tool.rb`                                 | Proxy (proto chain)   |
| `mini_magick/image.rb`                                | Proxy (proto chain)   |
| `image_processing/chainable.rb`                       | Proxy (proto chain)   |
| `active_storage/attachment.rb`                        | Proxy (proto chain)   |
| `active_storage/attached/one.rb`                      | Proxy (proto chain)   |
| `active_storage/attached/many.rb`                     | Proxy (proto chain)   |
| `mail/field.rb`                                       | Proxy (proto chain)   |
| `action_text/attachment.rb`                           | Proxy (proto chain)   |
| `warden/errors.rb`                                    | named method, no trap |
| `user_agent/browsers/base.rb`                         | Proxy (proto chain)   |
| `redis/commands.rb`                                   | Proxy (proto chain)   |
| `auth/sanitizer/sanitized_logger.rb`                  | Proxy (proto chain)   |
| `state_machines/state_context.rb`                     | Proxy (proto chain)   |
| `aasm/dsl_helper.rb`                                  | Proxy (proto chain)   |
| `flipper.rb`                                          | Proxy (module chain)  |
| `flipper/adapters/memoizable.rb`                      | Proxy (proto chain)   |
| `flipper/adapters/http/redacted_debug_output.rb`      | Proxy (proto chain)   |
| `flipper/named_proxy.rb`                              | Proxy (proto chain)   |
| `flipper/types/actor.rb`                              | Proxy (proto chain)   |
