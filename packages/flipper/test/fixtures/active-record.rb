# ruby packages/flipper/test/fixtures/active-record.rb
# Writes active-record.sqlite3 with the gem, and active-record.jsonl with what the gem
# reads back: its gate values, and which features are on for each actor.
$:.unshift File.expand_path("../../../../vendor/flipper/v1.5.1/lib", __dir__)
gem "activerecord", "8.1.4.1"
require "active_record"
require "erb"
require "json"
require "flipper/adapters/active_record"

database = File.join(__dir__, "active-record.sqlite3")
File.delete(database) if File.exist?(database)
ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: database, pragmas: { journal_mode: "delete" })
ActiveRecord::Migration.verbose = false
template = File.expand_path("../../../../vendor/flipper/v1.5.1/lib/generators/flipper/templates/migration.erb", __dir__)
eval ERB.new(File.read(template)).result_with_hash(migration_version: "[8.1]")
CreateFlipperTables.migrate(:up)

Flipper.register(:admins) { |actor| actor.flipper_properties["admin"] }
ACTORS = [["User;1", { "admin" => true, "plan" => "pro" }], ["Üser;日本", { "plan" => "basic", "age" => 21 }], ["Admin::User;3", {}]]
  .map { |id, properties| Flipper::Actor.new(id, properties) }

adapter = Flipper::Adapters::ActiveRecord.new
flipper = Flipper.new(adapter)
flipper.enable(:boolean)
flipper.enable_group(:group, :admins)
flipper.enable_actor(:actor, ACTORS[1])
flipper.enable_actor(:actor, ACTORS[2])
flipper.enable_percentage_of_actors(:percentage_of_actors, 41.687)
flipper.enable_percentage_of_time(:percentage_of_time, 100)
flipper.enable_expression(:expression, Flipper.any(Flipper.property(:plan).eq("pro"), Flipper.property(:age).gte(21)))
flipper.enable_percentage_of_actors(:"機能 🚀", 75)
flipper.enable_actor(:"機能 🚀", ACTORS[0])
flipper.add(:added)
flipper.enable(:disabled)
flipper.disable(:disabled)
adapter.sync_version = Flipper::SyncVersion.new("scope", 10)

File.write(File.join(__dir__, "active-record.jsonl"), JSON.generate(
  sync_version: adapter.sync_version.to_s,
  gates: adapter.get_all.transform_values { |gates| gates.transform_values { |value| value.is_a?(Set) ? value.sort : value } },
  enabled: flipper.features.sort_by(&:key).to_h { |feature| [feature.key, [feature.enabled?, *ACTORS.map { |actor| feature.enabled?(actor) }]] }
) + "\n")
