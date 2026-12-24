# Writes error-messages.json: ruby packages/strong-migrations/test/fixtures/error-messages.rb
require "json"

module StrongMigrations
  class << self
    attr_accessor :error_messages, :enabled_checks
  end
end

require_relative "../../../../vendor/strong-migrations/v3.0.0/lib/strong_migrations/error_messages"

File.write(
  File.join(__dir__, "error-messages.json"),
  "#{JSON.pretty_generate(StrongMigrations.error_messages)}\n",
)
