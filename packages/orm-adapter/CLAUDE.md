# @blazetrails/orm-adapter — Claude guide

## orm_adapter's non-ActiveRecord adapters are not ported (`DataMapper`, `MongoMapper`, `Mongoid`)

`@blazetrails/orm-adapter` ports `OrmAdapter::Base`, `ToAdapter` and the
ActiveRecord adapter. `adapters/data_mapper.rb`, `mongo_mapper.rb` and
`mongoid.rb` (`vendor/orm_adapter/v0.5.0/lib/orm_adapter/adapters/`) adapt
Ruby ORMs trails does not port, and each is required only
`if defined?` its ORM (`orm_adapter.rb`), so no trails process would load
one. Their unported-files rows, and their specs' rows, are permanent, as
Trilogy's are. Ruled by the operator on 2026-12-11.
