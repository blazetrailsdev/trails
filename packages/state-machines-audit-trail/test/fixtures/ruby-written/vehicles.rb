# Writes vehicles.sqlite3 and expected.json with the Ruby gems, on ruby 4.0.5:
#   gem install activerecord:8.1.4.1 sqlite3:2.10.1 state_machines:0.306.0 \
#     state_machines-activemodel:0.300.0 state_machines-activerecord:0.305.0 state_machines-audit_trail:4.1.0
#   ruby packages/state-machines-audit-trail/test/fixtures/ruby-written/vehicles.rb
abort "run this on ruby 4.0.5, not #{RUBY_VERSION}" unless RUBY_VERSION == "4.0.5"
gem "activerecord", "8.1.4.1"
gem "activesupport", "8.1.4.1"
gem "sqlite3", "2.10.1"
gem "state_machines", "0.306.0"
gem "state_machines-activemodel", "0.300.0"
gem "state_machines-activerecord", "0.305.0"
gem "state_machines-audit_trail", "4.1.0"
require "logger"
require "json"
require "active_support/time"
require "active_record"
require "state_machines-activerecord"
require "state_machines-audit_trail"

Time.zone_default = Time.find_zone!("UTC")
ActiveRecord.default_timezone = :utc
ActiveRecord::Base.time_zone_aware_attributes = true

database = File.expand_path("vehicles.sqlite3", __dir__)
File.delete(database) if File.exist?(database)
ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: database)
ActiveRecord::Base.lease_connection.execute("PRAGMA journal_mode = DELETE")

ActiveRecord::Schema.verbose = false
ActiveRecord::Schema.define do
  create_table :vehicles do |t|
    t.string :state
    t.integer :alarm_state
    t.integer :insurance_state
    t.string :driver
  end
  %i[state alarm_state insurance_state].each do |attribute|
    create_table :"vehicle_#{attribute}_transitions" do |t|
      t.references :vehicle, index: false
      t.string :namespace
      t.string :event
      t.string :from
      t.string :to
      t.string :context
      t.string :driver
      t.datetime :created_at
    end
  end
end

class VehicleStateTransition < ActiveRecord::Base
  belongs_to :vehicle
end

class VehicleAlarmStateTransition < ActiveRecord::Base
  belongs_to :vehicle
end

class VehicleInsuranceStateTransition < ActiveRecord::Base
  belongs_to :vehicle
end

class Vehicle < ActiveRecord::Base
  state_machine :state, initial: :parked do
    audit_trail context: %i[context driver]
    state :scrapped, value: nil
    event(:ignite) { transition parked: :idling }
    event(:shift_up) { transition idling: :first_gear, first_gear: :second_gear }
    event(:park) { transition %i[idling first_gear] => :parked }
    event(:scrap) { transition any => :scrapped }
    event(:restore) { transition scrapped: :parked }
  end

  state_machine :alarm_state, initial: :active, namespace: :alarm do
    audit_trail context: :context
    state :active, value: 10
    state :off, value: 0
    state :going_off, value: 25
    event(:enable) { transition off: :active }
    event(:disable) { transition %i[active going_off] => :off }
    event(:trigger) { transition active: :going_off }
  end

  state_machine :insurance_state, initial: :uninsured do
    audit_trail
    event(:buy) { transition uninsured: :fully_insured }
    event(:claim) { transition fully_insured: :under_review }
    event(:lapse) { transition %i[fully_insured under_review] => :uninsured }
  end

  def context(transition)
    transition.args&.first
  end
end

transitions = [VehicleStateTransition, VehicleAlarmStateTransition, VehicleInsuranceStateTransition]

geared = Vehicle.create!(driver: "Ann")
geared.ignite!("key")
geared.shift_up!
geared.disable_alarm!("fob")
geared.buy!

fast = Vehicle.create!(driver: "Élodie")
fast.ignite!
fast.shift_up!
fast.shift_up!("late")
fast.trigger_alarm!("window")
fast.buy!
fast.claim!

scrapped = Vehicle.create!
scrapped.scrap!("rust")
restored = Vehicle.create!(driver: "Bo")
restored.scrap!
restored.restore!
Vehicle.create!(state: "idling", alarm_state: 0, insurance_state: :under_review)

at = Time.utc(2026, 1, 2, 3, 4, 5.678901r)
transitions.each do |klass|
  klass.order(:id).each_with_index { |transition, i| transition.update_columns(created_at: at + i) }
end

plain = lambda do |attributes|
  attributes.transform_values do |value|
    value.is_a?(ActiveSupport::TimeWithZone) ? value.utc.strftime("%Y-%m-%dT%H:%M:%S.%6NZ") : value
  end
end

vehicles = Vehicle.order(:id).map do |vehicle|
  {
    id: vehicle.id,
    states: Vehicle.state_machines.keys.to_h { |name| [name, vehicle.public_send(name)] },
    state_names: Vehicle.state_machines.keys.to_h { |name| [name, vehicle.public_send(:"#{name}_name")] }
  }
end

scopes = Vehicle.state_machines.flat_map do |name, machine|
  machine.states.map(&:name).flat_map do |state|
    %w[with without].map do |prefix|
      scope = "#{prefix}_#{name}"
      { scope: scope, states: [state], ids: Vehicle.public_send(scope, state).order(:id).ids }
    end
  end
end
scopes += %w[with_states without_states].map do |scope|
  states = %i[scrapped first_gear]
  { scope: scope, states: states, ids: Vehicle.public_send(scope, *states).order(:id).ids }
end

rows = transitions.to_h { |klass| [klass.name, klass.order(:id).map { |row| plain.(row.attributes) }] }

fired = [
  [geared.id, :shift_up, ["clutch"], VehicleStateTransition],
  [fast.id, :scrap, ["crash"], VehicleStateTransition],
  [scrapped.id, :restore, [], VehicleStateTransition],
  [fast.id, :disable_alarm, ["code"], VehicleAlarmStateTransition],
  [geared.id, :claim, [], VehicleInsuranceStateTransition]
].map do |id, event, args, klass|
  result = nil
  Vehicle.transaction do
    vehicle = Vehicle.find(id)
    vehicle.public_send(:"#{event}!", *args)
    result = {
      id: id, event: event, args: args, transition_class: klass.name,
      vehicle: Vehicle.lease_connection.select_one("SELECT * FROM vehicles WHERE id = #{id}"),
      transition: klass.order(:id).last.attributes.except("created_at")
    }
    raise ActiveRecord::Rollback
  end
  result
end

File.write(
  File.expand_path("expected.json", __dir__),
  JSON.pretty_generate(vehicles: vehicles, scopes: scopes, transitions: rows, fired: fired) + "\n"
)
