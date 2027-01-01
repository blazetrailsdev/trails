# frozen_string_literal: true

# Writes passkey.json: the rows devise-webauthn saves on Rails when a user adds
# a passkey, and a sign-in with it that the gem accepts. Run in a checkout of
# devise-webauthn v0.6.0, with `gem "webauthn", "3.5.2"` added to its Gemfile and
# the bundle installed:
#
#   RAILS_ENV=test bundle exec ruby path/to/passkey.rb > passkey.json

require "bundler/setup"
require "devise/webauthn"
require "combustion"

Combustion.initialize! :active_model, :active_record, :action_controller, :action_view do
  config.load_defaults Rails.version.to_f
end

require "json"
require "action_dispatch/testing/integration"
require "webauthn/fake_client"

PASSWORD = "password123"
JSON_HEADERS = { "Accept" => "application/json" }.freeze

def session = ActionDispatch::Integration::Session.new(Rails.application)

def post!(browser, path, status, params = {})
  browser.post(path, params: params, headers: JSON_HEADERS, as: :json)
  raise "#{path} answered #{browser.response.status}" unless browser.response.status == status

  browser.response.body.presence && JSON.parse(browser.response.body)
end

Rails.application.reload_routes_unless_loaded

origin = WebAuthn.configuration.allowed_origins.first
client = WebAuthn::FakeClient.new(origin)
account = Account.create!(email: "ana@example.com", password: PASSWORD)

browser = session
post!(browser, "/accounts/sign_in", 201, account: { email: account.email, password: PASSWORD })
creation = post!(browser, "/accounts/passkey_registration_options", 200)
registration = client.create(challenge: creation["challenge"], user_verified: true)
post!(browser, "/accounts/passkeys", 201, name: "From Rails", public_key_credential: registration)

rows = {
  account: account.reload.attributes.slice("email", "encrypted_password", "webauthn_id"),
  webauthn_credential: WebauthnCredential.sole.attributes_before_type_cast.except("id", "account_id")
}

browser = session
request = post!(browser, "/accounts/passkey_authentication_options", 200)
sign_in = client.get(
  challenge: request["challenge"],
  user_verified: true,
  sign_count: 7,
  user_handle: WebAuthn.configuration.encoder.decode(account.webauthn_id)
)
post!(browser, "/accounts/sign_in", 201, public_key_credential: sign_in)
raise "the sign count was not saved" unless WebauthnCredential.sole.sign_count == 7

puts JSON.pretty_generate(origin: origin, **rows, challenge: request["challenge"], sign_in: sign_in)
