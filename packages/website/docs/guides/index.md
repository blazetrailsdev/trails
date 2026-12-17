---
title: Guides
description: Guides for Trails, laid out on the Rails Guides table of contents.
---

# Guides

These guides follow the sections and order of the Rails Guides table of contents
(`vendor/rails/v8.1.4.1/guides/source/documents.yaml`). The Rails Guides are a structural
reference only: they are CC BY-SA 4.0 and trails documentation is CC BY 4.0, so every
trails guide is written from scratch and no Rails Guides prose is copied or adapted
([LICENSES.md](https://github.com/blazetrailsdev/trails/blob/main/LICENSES.md)).

Coming from Rails? Start with [**Trails Idioms**](./idioms.md), the one-page translation
of naming, async, options-object and block conventions every guide uses. Each package's
ratified deviations from Rails are on its [package page](/api/README).

## Start Here

| Rails guide                | Trails guide                                                                                             | Packages                                                                                                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Getting Started with Rails | [Getting Started with Trails](./getting-started.md)                                                      | [trailties](/api/@blazetrails/trailties/README), [activerecord](/api/@blazetrails/activerecord/README), [actionpack](/api/@blazetrails/actionpack/README), [actionview](/api/@blazetrails/actionview/README) |
| Install Ruby on Rails      | Not applicable: trails installs with pnpm; the Node setup is in [Getting Started](./getting-started.md). | —                                                                                                                                                                                                            |

## Models

| Rails guide                   | Trails guide                                                                                                                                           | Packages                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Active Record Basics          | [Active Record Basics](./active-record-basics.md)                                                                                                      | [activerecord](/api/@blazetrails/activerecord/README)                                                      |
| Active Record Migrations      | [Active Record Migrations](./active-record-migrations.md)                                                                                              | [activerecord](/api/@blazetrails/activerecord/README)                                                      |
| Active Record Validations     | [Active Record Validations](./active-record-validations.md)                                                                                            | [activerecord](/api/@blazetrails/activerecord/README), [activemodel](/api/@blazetrails/activemodel/README) |
| Active Record Callbacks       | [Active Record Callbacks](./active-record-callbacks.md)                                                                                                | [activerecord](/api/@blazetrails/activerecord/README), [activemodel](/api/@blazetrails/activemodel/README) |
| Active Record Associations    | [Active Record Associations](./association-basics.md)                                                                                                  | [activerecord](/api/@blazetrails/activerecord/README)                                                      |
| Active Record Query Interface | Not yet written ([story](https://github.com/blazetrailsdev/tasks/blob/main/rfcs/0247-website-refresh/stories/website-guide-active-record-querying.md)) | [activerecord](/api/@blazetrails/activerecord/README), [arel](/api/@blazetrails/arel/README)               |
| Active Model Basics           | [Active Model Basics](./active-model-basics.md)                                                                                                        | [activemodel](/api/@blazetrails/activemodel/README)                                                        |

## Views

| Rails guide                    | Trails guide                                      | Packages                                                                                             |
| ------------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Action View Overview           | [Action View Overview](./action-view-overview.md) | [actionview](/api/@blazetrails/actionview/README)                                                    |
| Layouts and Rendering in Rails | [Guide](./layouts-and-rendering.md)               | [actionview](/api/@blazetrails/actionview/README), [actionpack](/api/@blazetrails/actionpack/README) |
| Action View Helpers            | [Action View Helpers](./action-view-helpers.md)   | [actionview](/api/@blazetrails/actionview/README)                                                    |
| Action View Form Helpers       | [Guide](./form-helpers.md)                        | [actionview](/api/@blazetrails/actionview/README)                                                    |

## Controllers

| Rails guide                       | Trails guide                                                                | Packages                                          |
| --------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------- |
| Action Controller Overview        | [Action Controller Overview](./action-controller-overview.md)               | [actionpack](/api/@blazetrails/actionpack/README) |
| Action Controller Advanced Topics | [Action Controller Advanced Topics](./action-controller-advanced-topics.md) | [actionpack](/api/@blazetrails/actionpack/README) |
| Rails Routing from the Outside In | [Trails Routing from the Outside In](./routing.md)                          | [actionpack](/api/@blazetrails/actionpack/README) |

## Other Components

| Rails guide                    | Trails guide                                                          | Packages                                                                                                               |
| ------------------------------ | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Active Support Core Extensions | [Active Support Core Extensions](./active-support-core-extensions.md) | [activesupport](/api/@blazetrails/activesupport/README)                                                                |
| Action Mailer Basics           | [Action Mailer Basics](./action-mailer-basics.md)                     | [actionmailer](/api/@blazetrails/actionmailer/README), [mail](/api/@blazetrails/mail/README)                           |
| Action Mailbox Basics          | [Action Mailbox Basics](./action-mailbox-basics.md)                   | [actionmailbox](/api/@blazetrails/actionmailbox/README)                                                                |
| Action Text Overview           | [Action Text Overview](./action-text-overview.md)                     | [actiontext](/api/@blazetrails/actiontext/README)                                                                      |
| Active Job Basics              | [Active Job Basics](./active-job-basics.md)                           | [activejob](/api/@blazetrails/activejob/README), [solid-queue](/api/@blazetrails/solid-queue/README)                   |
| Active Storage Overview        | [Active Storage Overview](./active-storage-overview.md)               | [activestorage](/api/@blazetrails/activestorage/README), [image-processing](/api/@blazetrails/image-processing/README) |
| Action Cable Overview          | [Action Cable Overview](./action-cable-overview.md)                   | [actioncable](/api/@blazetrails/actioncable/README), [solid-cable](/api/@blazetrails/solid-cable/README)               |

## Digging Deeper

| Rails guide                           | Trails guide                                                                                                                                                            | Packages                                                                                                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rails Internationalization (I18n) API | [Guide](./i18n.md)                                                                                                                                                      | [i18n](/api/@blazetrails/i18n/README), [activesupport](/api/@blazetrails/activesupport/README)                                                                                                   |
| Testing Rails Applications            | [Testing Trails Applications](./testing.md)                                                                                                                             | [trailties](/api/@blazetrails/trailties/README), [actionpack](/api/@blazetrails/actionpack/README), [activesupport](/api/@blazetrails/activesupport/README)                                      |
| Debugging Rails Applications          | [Guide](./debugging-rails-applications.md)                                                                                                                              | [trailties](/api/@blazetrails/trailties/README), [activesupport](/api/@blazetrails/activesupport/README)                                                                                         |
| Configuring Rails Applications        | [Guide](./configuring.md)                                                                                                                                               | [trailties](/api/@blazetrails/trailties/README)                                                                                                                                                  |
| The Rails Command Line                | [The Trails Command Line](./command-line.md)                                                                                                                            | [trailties](/api/@blazetrails/trailties/README), [thor](/api/@blazetrails/thor/README), [rake](/api/@blazetrails/rake/README)                                                                    |
| The Asset Pipeline                    | Not applicable: trails serves assets through Vite, not propshaft or importmap-rails (`docs/porting/out-of-scope.md`, "importmap-rails and propshaft are out of scope"). | —                                                                                                                                                                                                |
| Working with JavaScript in Rails      | [Working with JavaScript in Trails](./working-with-javascript-in-rails.md)                                                                                              | [vite-assets](/api/@blazetrails/vite-assets/README), [vite-trails](/api/@blazetrails/vite-trails/README), [turbo](/api/@blazetrails/turbo/README), [stimulus](/api/@blazetrails/stimulus/README) |
| The Rails Initialization Process      | [Guide](./initialization.md)                                                                                                                                            | [trailties](/api/@blazetrails/trailties/README)                                                                                                                                                  |
| Autoloading and Reloading             | [Autoloading and Reloading](./autoloading-and-reloading-constants.md)                                                                                                   | [zeitwerk](/api/@blazetrails/zeitwerk/README), [trailties](/api/@blazetrails/trailties/README)                                                                                                   |
| Active Support Instrumentation        | [Active Support Instrumentation](./active-support-instrumentation.md)                                                                                                   | [activesupport](/api/@blazetrails/activesupport/README)                                                                                                                                          |
| Using Rails for API-only Applications | [Using Trails for API-only Applications](./api-app.md)                                                                                                                  | [actionpack](/api/@blazetrails/actionpack/README), [trailties](/api/@blazetrails/trailties/README)                                                                                               |

## Going to Production

| Rails guide                           | Trails guide                                                | Packages                                                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tuning Performance for Deployment     | [Guide](./tuning-performance-for-deployment.md)             | [trailties](/api/@blazetrails/trailties/README), [activerecord](/api/@blazetrails/activerecord/README)                                                            |
| Caching with Rails: An Overview       | [Caching with Trails: An Overview](./caching-with-rails.md) | [activesupport](/api/@blazetrails/activesupport/README), [actionview](/api/@blazetrails/actionview/README), [solid-cache](/api/@blazetrails/solid-cache/README)   |
| Securing Rails Applications           | [Securing Trails Applications](./security.md)               | [actionpack](/api/@blazetrails/actionpack/README), [activerecord](/api/@blazetrails/activerecord/README), [activesupport](/api/@blazetrails/activesupport/README) |
| Error Reporting in Rails Applications | [Guide](./error-reporting.md)                               | [activesupport](/api/@blazetrails/activesupport/README)                                                                                                           |

## Advanced Active Record

| Rails guide                  | Trails guide                                                                                                                                                     | Packages                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Active Record and PostgreSQL | Not yet written ([story](https://github.com/blazetrailsdev/tasks/blob/main/rfcs/0247-website-refresh/stories/website-guide-active-record-postgresql.md))         | [activerecord](/api/@blazetrails/activerecord/README), [pg](/api/@blazetrails/pg/README) |
| Multiple Databases           | Not yet written ([story](https://github.com/blazetrailsdev/tasks/blob/main/rfcs/0247-website-refresh/stories/website-guide-active-record-multiple-databases.md)) | [activerecord](/api/@blazetrails/activerecord/README)                                    |
| Active Record Encryption     | [Active Record Encryption](./active-record-encryption.md)                                                                                                        | [activerecord](/api/@blazetrails/activerecord/README)                                    |
| Composite Primary Keys       | [Composite Primary Keys](./active-record-composite-primary-keys.md)                                                                                              | [activerecord](/api/@blazetrails/activerecord/README)                                    |

## Extending Rails

| Rails guide                                           | Trails guide                               | Packages                                                                                                                                  |
| ----------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| The Basics of Creating Rails Plugins                  | [Guide](./plugins.md)                      | [trailties](/api/@blazetrails/trailties/README)                                                                                           |
| Rails on Rack                                         | [Guide](./rails-on-rack.md)                | [rack](/api/@blazetrails/rack/README), [actionpack](/api/@blazetrails/actionpack/README), [trailties](/api/@blazetrails/trailties/README) |
| Creating and Customizing Rails Generators & Templates | [Guide](./generators.md)                   | [trailties](/api/@blazetrails/trailties/README), [thor](/api/@blazetrails/thor/README)                                                    |
| Getting Started with Engines                          | [Guide](./engines.md)                      | [trailties](/api/@blazetrails/trailties/README)                                                                                           |
| Rails Application Templates                           | [Guide](./rails-application-templates.md)  | [trailties](/api/@blazetrails/trailties/README), [thor](/api/@blazetrails/thor/README)                                                    |
| Threading and Code Execution in Rails                 | [Guide](./threading-and-code-execution.md) | [activesupport](/api/@blazetrails/activesupport/README), [trailties](/api/@blazetrails/trailties/README)                                  |

## Contributing

How trails is built and how to port a Rails file: [CONTRIBUTING.md](https://github.com/blazetrailsdev/trails/blob/main/CONTRIBUTING.md).
