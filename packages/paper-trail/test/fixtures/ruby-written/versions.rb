# Writes versions.sqlite3 and expected.json with the Ruby gem:
#   ruby -I vendor/paper-trail/v17.0.1/lib packages/paper-trail/test/fixtures/ruby-written/versions.rb
gem "activerecord", "8.1.4.1"
gem "activesupport", "8.1.4.1"
gem "sqlite3", "2.10.1"
require "logger"
require "json"
require "active_record"
require "paper_trail"

Time.zone_default = Time.find_zone!("UTC")
ActiveRecord.default_timezone = :utc
ActiveRecord::Base.time_zone_aware_types = [:datetime, :time]
ActiveRecord::Base.time_zone_aware_attributes = true
ActiveRecord.use_yaml_unsafe_load = false
ActiveRecord.yaml_column_permitted_classes = [
  ActiveRecord::Type::Time::Value, ActiveSupport::TimeWithZone, ActiveSupport::TimeZone,
  BigDecimal, Date, Symbol, Time
]

database = File.expand_path("versions.sqlite3", __dir__)
File.delete(database) if File.exist?(database)
ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: database, journal_mode: "delete")
ActiveRecord::Base.lease_connection.execute("PRAGMA journal_mode = DELETE")

ActiveRecord::Schema.verbose = false
ActiveRecord::Schema.define do
  create_table :widgets do |t|
    t.string :name
    t.text :a_text
    t.integer :an_integer
    t.float :a_float
    t.decimal :a_decimal, precision: 6, scale: 4
    t.datetime :a_datetime, precision: 6
    t.time :a_time
    t.date :a_date
    t.boolean :a_boolean
    t.string :type
    t.timestamps null: true, precision: 6
  end
  create_table :animals do |t|
    t.string :name
    t.string :species
  end
  create_table :versions do |t|
    t.string :item_type, null: false
    t.bigint :item_id, null: false
    t.string :item_subtype
    t.string :event, null: false
    t.string :whodunnit
    t.text :object, limit: 1_073_741_823
    t.text :object_changes, limit: 1_073_741_823
    t.datetime :created_at, precision: 6
  end
end

class Widget < ActiveRecord::Base
  has_paper_trail
end

class Animal < ActiveRecord::Base
  has_paper_trail
  self.inheritance_column = "species"
end

class Dog < Animal
end

at = Time.utc(2026, 1, 2, 3, 4, 5.678901r)
PaperTrail.request.whodunnit = "42"
widget = Widget.create!(
  name: "Henry", a_text: "first: line\n- 'second' \"line\" é\n", an_integer: 42, a_float: 2.0,
  a_decimal: BigDecimal("12.3456"), a_datetime: at, a_time: Time.utc(2000, 1, 1, 6, 7, 8),
  a_date: Date.new(2026, 1, 2), a_boolean: true, created_at: at, updated_at: at
)
widget.update!(name: "true", a_float: 1.5, a_boolean: false, a_text: nil, updated_at: at + 1)
widget.update!(
  name: "null", an_integer: nil, a_float: nil, a_decimal: 3, a_datetime: nil, a_time: nil,
  a_date: nil, a_boolean: nil, updated_at: at + 2
)
other = Widget.create!(name: "Other", a_float: 20.0, created_at: at, updated_at: at)
other.update!(name: "Other 2", updated_at: at + 1)
PaperTrail.request.whodunnit = nil
widget.destroy!
dog = Dog.create!(name: "Rex")
dog.update!(name: "Max")
dog.destroy!
PaperTrail::Version.order(:id).each_with_index { |v, i| v.update_columns(created_at: at + i) }

plain = lambda do |value|
  # A Value read back from YAML has no delegate in Ruby, so only its class is comparable.
  next { "class" => "ActiveRecord::Type::Time::Value" } if ActiveRecord::Type::Time::Value === value
  case value
  when Hash then value.to_h { |k, v| [k, plain.(v)] }
  when Array then value.map(&plain)
  when BigDecimal then { "decimal" => value.to_s("F") }
  when Float then { "float" => value }
  when Date then { "date" => value.iso8601 }
  when Time, ActiveSupport::TimeWithZone then { "time" => value.utc.strftime("%Y-%m-%dT%H:%M:%S.%6NZ") }
  else value
  end
end

versions = PaperTrail::Version.order(:id).map do |v|
  reified = v.reify
  {
    id: v.id, event: v.event, whodunnit: v.whodunnit, item_type: v.item_type,
    item_subtype: v.item_subtype, changeset: plain.(v.changeset.to_h),
    reified: reified && { class: reified.class.name, attributes: plain.(reified.attributes) }
  }
end
queries = [
  { name: "Henry" }, { name: "true" }, { an_integer: 42 }, { a_float: 2.0 }, { a_float: 1.5 },
  { a_boolean: true }, { a_boolean: false }, { a_text: nil }, { name: "Henry", an_integer: 42 }
].map { |attrs| { attributes: plain.(attrs), ids: PaperTrail::Version.where_object(**attrs).order(:id).ids } }

File.write(
  File.expand_path("expected.json", __dir__),
  JSON.pretty_generate(versions: versions, queries: queries) + "\n"
)
