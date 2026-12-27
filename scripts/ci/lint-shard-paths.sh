#!/usr/bin/env bash
set -euo pipefail

shard="${1:?usage: lint-shard-paths.sh <shard>}"

activerecord=(packages/activerecord)
rails_and_scripts=(packages/activemodel packages/actionpack packages/trailties scripts)
rest_a=(
  packages/actiontext packages/activejob packages/activerecord-cli
  packages/builder packages/chronic packages/devise-two-factor packages/et-orbi packages/listen
  packages/mysql2 packages/pg packages/rack packages/rack-proxy
  packages/rack-session packages/rack-test packages/rake packages/ruby-compat
  packages/solid-cache packages/sqlite3 packages/vitest-matchers packages/website
)
rest_b=(
  packages/actioncable packages/actionmailbox packages/actionmailer
  packages/actionview packages/bcrypt packages/date packages/did-you-mean
  packages/fugit packages/i18n packages/image-processing packages/libxml-ruby
  packages/mini-magick packages/raabro packages/connection-pool packages/rack-attack packages/rack-cache packages/rack-contrib packages/rack-cors packages/rack-timeout packages/redis packages/redis-client
  packages/rack-protection packages/solid-queue packages/turbo packages/tzinfo
  packages/vite-trails packages/vite-plugin-trails
)
rest_c=(
  packages/activestorage packages/activesupport packages/arel packages/devise
  packages/devise-i18n packages/devise-invitable packages/devise-passwordless
  packages/devise-security packages/discard packages/ember-cli-trails packages/flipper packages/geared-pagination
  packages/jbuilder
  packages/lexxy packages/orm-adapter packages/pagy packages/paper-trail packages/pundit
  packages/responders packages/solid-cable packages/strong-migrations packages/thor
  packages/trails-i18n packages/warden
)
rest_d=(
  packages/addressable packages/autolink packages/browser-runtime packages/chunky-png
  packages/crass packages/dalli packages/dotenv packages/globalid packages/hashie
  packages/html-sanitizer packages/jwt packages/libxml2-wasm packages/mail packages/marcel
  packages/mini-mime packages/msgpack packages/net-smtp packages/nokogiri packages/oauth2
  packages/omniauth packages/omniauth-auth0 packages/omniauth-entra-id packages/omniauth-facebook packages/omniauth-github packages/omniauth-gitlab packages/omniauth-google-oauth2 packages/omniauth-oauth2 packages/omniauth-openid
  packages/rackup
  packages/rotp packages/rqrcode packages/rqrcode-core packages/sanitize
  packages/state-machines packages/useragent packages/web-push packages/zeitwerk
)

case "$shard" in
  activerecord) printf '%s\n' "${activerecord[@]}" ;;
  rails-and-scripts) printf '%s\n' "${rails_and_scripts[@]}" ;;
  rest-a) printf '%s\n' "${rest_a[@]}" ;;
  rest-b) printf '%s\n' "${rest_b[@]}" ;;
  rest-c) printf '%s\n' "${rest_c[@]}" ;;
  rest-d) printf '%s\n' "${rest_d[@]}" ;;
  rest)
    echo .
    for path in "${activerecord[@]}" "${rails_and_scripts[@]}" "${rest_a[@]}" "${rest_b[@]}" "${rest_c[@]}" "${rest_d[@]}"; do
      printf '%s\n' --ignore-pattern "$path/**"
    done
    ;;
  *)
    echo "lint-shard-paths.sh: unknown shard '$shard'" >&2
    exit 1
    ;;
esac
