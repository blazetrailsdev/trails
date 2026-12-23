# frozen_string_literal: true

rails = ENV.fetch("RAILS_DIR") { Dir[File.expand_path("../../vendor/rails/v*", __dir__)].max }
%w[activesupport actionview actionpack].each { |gem| $LOAD_PATH.unshift File.join(rails, gem, "lib") }

gem "rack-session", "~> 2.1"
require "active_support"
require "action_controller"
require "action_dispatch"

routes = ActionDispatch::Routing::RouteSet.new
routes.draw { resources(:rooms) { resources :messages } }

DEFAULTS = { host: "chat.example.com", protocol: "https://" }.freeze
URL_OPTIONS = {
  host: "chat.example.com", port: nil, protocol: "https://",
  _recall: { controller: "rooms", action: "show", id: "1" }
}.merge!(DEFAULTS).merge!(script_name: "").freeze

class Host
  def default_url_options = DEFAULTS
  def url_options = URL_OPTIONS
end
Host.include routes.url_helpers
Host.class_eval do
  def default_url_options = DEFAULTS
  def url_options = URL_OPTIONS
end

Param = Struct.new(:to_param)
t = Host.new
room = Param.new("12")
message = Param.new("3456")

class Tokens < ActionController::Base
  Request = Struct.new(:env, :path)
  attr_accessor :request
  self.per_form_csrf_tokens = true
  public :encode_csrf_token, :decode_csrf_token, :normalize_action_path, :mask_token, :masked_authenticity_token
end
key = OpenSSL::Digest::SHA256.digest("key")
masked = key + key
token = Base64.urlsafe_encode64(OpenSSL::Digest::SHA256.digest("chat"), padding: false)
c = Tokens.allocate
c.instance_variable_set(:@_request, Tokens::Request.new({ "action_controller.csrf_token" => token }, "/rooms/12"))
def c.request = @_request
form_options = { action: "/rooms/12/messages/3456/boosts", method: "post" }

def bench(name)
  deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 0.4
  yield while Process.clock_gettime(Process::CLOCK_MONOTONIC) < deadline
  slices = Array.new(300) do
    t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC, :nanosecond)
    i = 0
    while i < 200
      yield
      i += 1
    end
    (Process.clock_gettime(Process::CLOCK_MONOTONIC, :nanosecond) - t0) / 200.0
  end
  puts format("%-40s%8.0f", name, slices.sort[30])
end

puts "#{RUBY_DESCRIPTION}, Rails #{ActionPack.version}: p10 ns per call"
bench("room_path(room)") { t.room_path(room) }
bench("room_message_path(room, message)") { t.room_message_path(room, message) }
bench("room_messages_path(room, before:)") { t.room_messages_path(room, before: 7) }
bench("room_message_url(room, message)") { t.room_message_url(room, message) }
bench("encode_csrf_token") { c.encode_csrf_token(masked) }
bench("decode_csrf_token") { c.decode_csrf_token(token) }
bench("HMAC.digest") { OpenSSL::HMAC.digest(OpenSSL::Digest::SHA256.new, key, "/rooms/12/messages#post") }
bench("normalize_action_path") { c.normalize_action_path(form_options[:action]) }
bench("mask_token") { c.mask_token(key) }
bench("masked_authenticity_token") { c.masked_authenticity_token(form_options: form_options) }
