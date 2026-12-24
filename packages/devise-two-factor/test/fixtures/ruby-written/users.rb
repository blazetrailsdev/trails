# Writes users.json with the Ruby gems, or reads rows that trails wrote:
#   ruby packages/devise-two-factor/test/fixtures/ruby-written/users.rb
#   ruby packages/devise-two-factor/test/fixtures/ruby-written/users.rb read rows.json
# The keys are throwaway ones, the same as in test/trails-app/config/application.ts.
vendor = File.expand_path("../../../../../vendor", __dir__)
%w[activesupport activemodel activerecord railties actionpack actionview].each { |lib| $:.unshift "#{vendor}/rails/v8.1.4.1/#{lib}/lib" }
%w[devise/v5.0.4 warden/v1.2.9 orm_adapter/v0.5.0 responders/v3.2.1 rotp/v6.4.0 devise-two-factor/v6.4.1].each { |lib| $:.unshift "#{vendor}/#{lib}/lib" }
gem "sqlite3", "2.10.1"
gem "pg", "1.7.0"
require "json"
require "logger"
require "active_record"
require "active_record/connection_adapters/postgresql_adapter"
require "active_support/testing/time_helpers"
require "devise"
require "devise/orm/active_record"
require "devise-two-factor"

include ActiveSupport::Testing::TimeHelpers

KEYS = {
  primary_key: "x7VbnQk2Lw9RfTz4HsYc8MdJp3GaUe6N",
  deterministic_key: "Jq5WmXr8Ct2KvZy7BhNs4PfDg9LaEu3T",
  key_derivation_salt: "Rf6YkTn3Hd8QwVx5GjMz2BsCp7LeAu9S"
}
CUSTOM_KEY = "Zt4HnWp9Kx2VbRc7MfQy5JgDs8LaEu3T"
NOW = Time.at(1_800_000_000)

Devise.stretches = 4
Devise.pepper = "3f1c7a"

ActiveRecord::Base.establish_connection(adapter: "sqlite3", database: ":memory:")
ActiveRecord::Schema.verbose = false
ActiveRecord::Schema.define do
  create_table :users do |t|
    t.string :email
    t.string :encrypted_password
    t.string :otp_secret
    t.integer :consumed_timestep
    t.boolean :otp_required_for_login
    t.text :otp_backup_codes
  end
end

class User < ActiveRecord::Base
  devise :two_factor_authenticatable, :two_factor_backupable, otp_number_of_backup_codes: 3
  serialize :otp_backup_codes, type: Array, coder: JSON
end

class KeyedUser < ActiveRecord::Base
  self.table_name = "users"
  devise :two_factor_authenticatable, otp_encrypted_attribute_options: { key: CUSTOM_KEY }
end

def configure(digest)
  ActiveRecord::Encryption.configure(**KEYS, hash_digest_class: digest, support_sha1_for_non_deterministic_encryption: false)
end

if ARGV[0] == "read"
  JSON.parse(File.read(ARGV[1])).each do |name, row|
    configure(name == "sha1" ? OpenSSL::Digest::SHA1 : OpenSSL::Digest::SHA256)
    User.lease_connection.execute("DELETE FROM users")
    User.lease_connection.insert_fixture(row.slice("email", "encrypted_password", "otp_secret", "consumed_timestep", "otp_required_for_login", "otp_backup_codes"), "users")
    user = (name == "custom_key" ? KeyedUser : User).first
    result = { otp_secret: user.otp_secret == row["plain_otp_secret"], password: user.valid_password?(row["password"]) }
    travel_to(Time.at(row["now"])) do
      code = user.otp.at(Time.now)
      result[:used_code] = user.validate_and_consume_otp!(row["used_code"])
      result[:next_code] = user.validate_and_consume_otp!(user.otp.at(Time.now + 30))
    end
    result[:backup_code] = user.invalidate_otp_backup_code!(row["plain_backup_codes"][0]) if user.is_a?(User)
    puts "#{name}: #{result}"
  end
  exit
end

def write(klass, digest)
  configure(digest)
  secret = klass.generate_otp_secret
  user = klass.new(email: "ada@example.com", password: "correct horse battery", otp_required_for_login: true, otp_secret: secret)
  plain = user.is_a?(User) ? user.generate_otp_backup_codes! : []
  user.save!(validate: false)
  used_code = nil
  travel_to(NOW) do
    used_code = user.current_otp
    raise "not accepted" unless user.validate_and_consume_otp!(used_code)
  end
  row = User.lease_connection.select_one("SELECT * FROM users WHERE id = #{user.id}").except("id")
  codes = JSON.parse(row["otp_backup_codes"] || "[]")
  array = ActiveRecord::ConnectionAdapters::PostgreSQL::OID::Array.new(ActiveRecord::Type::String.new).serialize(codes)
  row.merge(
    "otp_required_for_login" => true,
    "otp_backup_codes_array" => array.encoder.encode(array.values),
    "password" => "correct horse battery",
    "plain_otp_secret" => secret,
    "plain_backup_codes" => plain,
    "used_code" => used_code,
    "now" => NOW.to_i
  )
end

rows = {
  sha256: write(User, OpenSSL::Digest::SHA256),
  sha1: write(User, OpenSSL::Digest::SHA1),
  custom_key: write(KeyedUser, OpenSSL::Digest::SHA256)
}
File.write(File.expand_path("users.json", __dir__), JSON.pretty_generate(rows) + "\n")
