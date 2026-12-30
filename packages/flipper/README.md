# @blazetrails/flipper

The port of the [flipper](https://github.com/flippercloud/flipper) gem 1.5.1,
feature flags for Rails. The port is in progress (RFC 0407): the version, the
metadata, the error classes, the `Memory` and `Noop` instrumenters, `Typecast`,
the JSON and gzip serializers, `Registry`, `SyncVersion`, `SemVer`, `Actor`,
`Identifier`, `Groups`, the value types, the expression functions, `Expression`,
the gates, `GateValues`, `FeatureCheckContext`, `Adapter`, the `Memory`,
`Memoizable`, `Wrapper` and `Strict` adapters and the JSON export are here.
Features, the storage adapters, the UI and the API are not yet, so this package
cannot check a flag today.

One package holds what upstream splits into 12 gems. It requires only
`@blazetrails/ruby-compat`, `date` and `rack`. A part that needs another package,
such as the ActiveRecord adapter, will have its own import path, and that package
is an optional peer you install yourself.
