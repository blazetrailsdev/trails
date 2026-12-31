# frozen_string_literal: true

# Writes ceremonies.json: registrations and sign-ins made by the webauthn gem's
# fake client, one per key type it can make. Run with webauthn 3.5.2 installed:
#
#   ruby ceremonies.rb > ceremonies.json

require "json"
require "webauthn"
require "webauthn/fake_client"

ORIGIN = "https://auth.example.com"

ceremonies = ["ES256", "RS256", "EdDSA"].to_h do |algorithm|
  relying_party = WebAuthn::RelyingParty.new(allowed_origins: [ORIGIN], name: "Example", algorithms: [algorithm])
  client = WebAuthn::FakeClient.new(ORIGIN)

  creation = relying_party.options_for_registration(user: { id: WebAuthn.generate_user_id, name: "ana" })
  registration = client.create(challenge: creation.challenge, credential_algorithm: algorithm)
  registered = relying_party.verify_registration(registration, creation.challenge)

  request = relying_party.options_for_authentication(allow: [registered.id])
  sign_in = client.get(challenge: request.challenge, sign_count: 7, user_handle: "ana-handle")
  relying_party.verify_authentication(
    sign_in, request.challenge, public_key: registered.public_key, sign_count: registered.sign_count
  )

  [algorithm, {
    registration_challenge: creation.challenge,
    registration: registration,
    id: registered.id,
    public_key: registered.public_key,
    sign_in_challenge: request.challenge,
    sign_in: sign_in
  }]
end

puts JSON.pretty_generate(origin: ORIGIN, ceremonies: ceremonies)
