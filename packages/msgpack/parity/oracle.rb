require "json"

MSGPACK_VERSION = "1.8.0"
ACTIVESUPPORT_VERSION = "8.1.4.1"

begin
  gem "msgpack", "= #{MSGPACK_VERSION}"
  gem "activesupport", "= #{ACTIVESUPPORT_VERSION}"
  gem "activerecord", "= #{ACTIVESUPPORT_VERSION}"
rescue Gem::LoadError => e
  found = Gem::Specification.select { |s| %w[msgpack activesupport activerecord].include?(s.name) }
  abort "oracle.rb needs msgpack #{MSGPACK_VERSION} and activesupport/activerecord " \
    "#{ACTIVESUPPORT_VERSION}, found #{found.map(&:full_name).sort.join(", ")}: #{e.message}"
end

%w[bigdecimal date ipaddr pathname set uri zlib].each do |name|
  spec = Gem::Specification.select { |s| s.name == name && s.default_gem? }.first
  gem name, "= #{spec.version}" if spec
end

tzinfo_data = Dir[File.expand_path("../../../vendor/tzinfo-data/*/lib", __dir__)].first
$LOAD_PATH.unshift(tzinfo_data) if tzinfo_data

require "msgpack"
unless MessagePack::VERSION == MSGPACK_VERSION
  abort "oracle.rb needs msgpack #{MSGPACK_VERSION}, loaded #{MessagePack::VERSION}"
end

require "active_support"
require "active_support/all"
require "active_support/message_pack"
require "active_support/cache"
require "active_record"
require "active_record/encryption"
require "active_record/encryption/message_pack_message_serializer"

$VERBOSE = nil
Encoding.default_external = Encoding::UTF_8
Encoding.default_internal = nil

HasValue = Struct.new(:value) do
  def self.utf8_text(value)
    return value if value.instance_of?(String) && value.encoding == Encoding::UTF_8
    raise ArgumentError, "not a UTF-8 String"
  end
end

class ParityFromMsgpackExt < HasValue
  def self.from_msgpack_ext(string) = new(utf8_text(string).delete_suffix("!"))
  def to_msgpack_ext = "#{value}!"
end

class ParityJsonCreate < HasValue
  def self.json_create(hash) = new(utf8_text(hash.is_a?(Hash) ? hash["value"] : nil))
  def as_json = { "value" => value }
end

class ParityUnserializable < HasValue
  def to_s = "#<ParityUnserializable>"
end

ParityMissing = Class.new(ParityFromMsgpackExt) { def self.name = "ParityMissing" }
Object.send(:remove_const, :ParityMissing).then { |klass| MISSING_CLASS = klass }

def unhex(spec)
  bytes = [spec["bytes"]].pack("H*")
  spec["times"] ? bytes * Integer(spec["times"]) : bytes
end

def build(spec)
  case spec["t"]
  when "nil" then nil
  when "bool" then spec["v"] == "true"
  when "int" then Integer(spec["v"])
  when "float" then build_float(spec["v"])
  when "str" then unhex(spec).force_encoding(spec["enc"])
  when "bin" then unhex(spec)
  when "sym" then unhex(spec).force_encoding("UTF-8").to_sym
  when "array"
    v = spec["v"].map { |e| build(e) }
    spec["times"] ? v * Integer(spec["times"]) : v
  when "map"
    h = {}
    spec["v"].each { |k, v| h[build(k)] = build(v) }
    Integer(spec["times"]).times { |i| h[i] = nil } if spec["times"]
    h
  when "nest"
    Integer(spec["depth"]).times.inject(build(spec["v"])) { |v, _| [v] }
  when "ext" then MessagePack::ExtensionValue.new(Integer(spec["type"]), unhex(spec))
  when "bigdecimal" then BigDecimal(spec["v"])
  when "rational" then Rational(Integer(spec["n"]), Integer(spec["d"]))
  when "complex" then Complex.rect(build(spec["re"]), build(spec["im"]))
  when "date" then Date.civil(Integer(spec["y"]), Integer(spec["m"]), Integer(spec["d"]))
  when "datetime"
    DateTime.civil(
      *spec.values_at("y", "m", "d", "h", "mi").map { |v| Integer(v) },
      Integer(spec["s"]) + Rational(Integer(spec["ns"]), 1_000_000_000),
      Rational(Integer(spec["off"]), 86_400)
    )
  when "time"
    Time.at(Integer(spec["sec"]), Integer(spec["nsec"]), :nanosecond, in: Integer(spec["off"]))
  when "twz"
    ActiveSupport::TimeWithZone.new(
      Time.at(Integer(spec["sec"]), Integer(spec["nsec"]), :nanosecond, in: "UTC"),
      ActiveSupport::TimeZone[spec["zone"]]
    )
  when "timezone" then ActiveSupport::TimeZone[spec["name"]]
  when "duration"
    ActiveSupport::Duration.new(
      build(spec["value"]), spec["parts"].to_h { |k, v| [k.to_sym, build(v)] }
    )
  when "range" then Range.new(build(spec["begin"]), build(spec["end"]), spec["excl"] == "true")
  when "set" then Set.new(spec["v"].map { |e| build(e) })
  when "uri" then URI.parse(spec["v"])
  when "ipaddr" then IPAddr.new(spec["v"])
  when "pathname" then Pathname.new(spec["v"])
  when "regexp"
    options = { "m" => Regexp::MULTILINE, "i" => Regexp::IGNORECASE, "x" => Regexp::EXTENDED }
    Regexp.new(spec["source"], spec["opts"].each_char.sum { |c| options.fetch(c) })
  when "hwia"
    h = {}
    spec["v"].each { |k, v| h[build(k)] = build(v) }
    hwia = ActiveSupport::HashWithIndifferentAccess.new(h)
    hwia.default = build(spec["default"]) if spec["default"]
    hwia.default_proc = proc { } if spec["proc"]
    hwia
  when "safebuffer"
    buffer = ActiveSupport::SafeBuffer.new(spec["v"])
    buffer.sub!(/\z/, "") if spec["safe"] == "false"
    buffer
  when "object"
    (spec["class"] == "ParityMissing" ? MISSING_CLASS : Object.const_get(spec["class"])).new(spec["v"])
  when "entry"
    ActiveSupport::Cache::Entry.new(
      build(spec["v"]), expires_at: build(spec["expiresAt"]), version: build(spec["version"])
    )
  when "message"
    ActiveRecord::Encryption::Message.new(
      payload: build(spec["p"]), headers: spec["h"].to_h { |k, v| [k, build(v)] }
    )
  else raise ArgumentError, "unknown spec type #{spec["t"].inspect}"
  end
end

def build_float(v)
  case v
  when "NaN" then Float::NAN
  when "Infinity" then Float::INFINITY
  when "-Infinity" then -Float::INFINITY
  else Float(v)
  end
end

def hex(string) = string.unpack1("H*").upcase

def pairs(hash) = hash.map { |k, v| [describe(k), describe(v)] }

def describe(value)
  value = value.dup if value.frozen? && [ActiveSupport::TimeWithZone, URI::Generic].any? { |klass| klass === value }
  case value
  when nil then ["nil"]
  when true, false then ["bool", value.to_s]
  when Integer then ["int", value.to_s]
  when Float then ["float", hex([value].pack("G"))]
  when ActiveSupport::SafeBuffer then ["safebuffer", hex(value), value.html_safe?.to_s]
  when String then [value.encoding == Encoding::BINARY ? "bin" : "str", hex(value)]
  when Symbol then ["sym", hex(value.name)]
  when Array then ["array", *value.map { |v| describe(v) }]
  when ActiveSupport::HashWithIndifferentAccess then ["hwia", *pairs(value)]
  when Hash then ["map", *pairs(value)]
  when MessagePack::ExtensionValue then ["ext", value.type.to_s, hex(value.payload)]
  when BigDecimal then ["bigdecimal", value.to_s]
  when Rational then ["rational", value.numerator.to_s, value.denominator.to_s]
  when Complex then ["complex", describe(value.real), describe(value.imaginary)]
  when ActiveSupport::TimeWithZone
    ["twz", value.utc.to_i.to_s, value.nsec.to_s, hex(value.time_zone.name)]
  when DateTime
    ["datetime", value.jd.to_s, value.hour.to_s, value.min.to_s, value.sec.to_s,
     value.sec_fraction.to_s, value.offset.to_s]
  when Date then ["date", value.jd.to_s]
  when Time then ["time", value.to_i.to_s, value.nsec.to_s, value.utc_offset.to_s]
  when ActiveSupport::TimeZone then ["timezone", hex(value.name)]
  when ActiveSupport::Duration
    ["duration", describe(value.value),
     *ActiveSupport::Duration::PARTS.filter_map { |p| [p.to_s, describe(value._parts[p])] if value._parts.key?(p) }]
  when Range then ["range", describe(value.begin), describe(value.end), value.exclude_end?.to_s]
  when Set then ["set", *value.map { |v| describe(v) }]
  when URI::Generic then ["uri", value.class.name, hex(value.to_s)]
  when IPAddr then ["ipaddr", hex(value.to_s), value.prefix.to_s]
  when Pathname then ["pathname", hex(value.to_s)]
  when Regexp then ["regexp", hex(value.to_s)]
  when HasValue then ["object", value.class.name, hex(value.value)]
  when ActiveSupport::Cache::Entry
    ["entry", describe(value.value), describe(value.expires_at), describe(value.version)]
  when ActiveRecord::Encryption::Message
    ["message", describe(value.payload), *value.headers.map { |k, v| ["header:#{hex(k.to_s)}", describe(v)] }]
  else ["other", value.class.name]
  end
end

def factory(with = nil)
  factory = MessagePack::Factory.new
  extensions = ActiveSupport::MessagePack::Extensions
  extensions.install(factory)
  extensions.install_unregistered_type_error(factory) if with == :error
  extensions.install_unregistered_type_fallback(factory) if with == :fallback
  factory
end

def timestamp_factory
  MessagePack::Factory.new.tap do |factory|
    factory.register_type(
      MessagePack::Timestamp::TYPE, Time,
      packer: MessagePack::Time::Packer, unpacker: MessagePack::Time::Unpacker
    )
  end
end

Surface = Struct.new(:factory, :dump, :load)

def factory_surface(name, factory)
  Surface.new(name, ->(v, _) { factory.dump(v) }, ->(bytes) { factory.load(bytes) })
end

CODER = ActiveSupport::Cache::Coder.new(
  ActiveSupport::Cache::SerializerWithFallback[:message_pack], Zlib
)
MESSAGE_SERIALIZER = ActiveRecord::Encryption::MessagePackMessageSerializer.new

SURFACES = {
  "native" => factory_surface("MessagePack::DefaultFactory", MessagePack::DefaultFactory),
  "float32" => Surface.new(
    "MessagePack::DefaultFactory",
    ->(v, _) { MessagePack::DefaultFactory.packer.write_float32(v).full_pack },
    ->(bytes) { MessagePack::DefaultFactory.load(bytes) }
  ),
  "timestamp" => factory_surface("MessagePack::Timestamp", timestamp_factory),
  "extensions" => factory_surface("Extensions.install", factory),
  "error" => factory_surface("Extensions.install_unregistered_type_error", factory(:error)),
  "fallback" => factory_surface("Extensions.install_unregistered_type_fallback", factory(:fallback)),
  "serializer" => Surface.new(
    "ActiveSupport::MessagePack",
    ->(v, _) { ActiveSupport::MessagePack.dump(v) },
    ->(bytes) { ActiveSupport::MessagePack.load(bytes) }
  ),
  "cache" => Surface.new(
    "ActiveSupport::MessagePack::CacheSerializer",
    ->(v, _) { ActiveSupport::MessagePack::CacheSerializer.dump(v.is_a?(ActiveSupport::Cache::Entry) ? v.pack : v) },
    ->(bytes) { ActiveSupport::MessagePack::CacheSerializer.load(bytes) }
  ),
  "coder" => Surface.new(
    "ActiveSupport::Cache::Coder",
    ->(v, spec) { CODER.dump_compressed(v, build_float(spec["threshold"])) },
    ->(bytes) { CODER.load(bytes) }
  ),
  "encryption" => Surface.new(
    "ActiveRecord::Encryption::MessagePackMessageSerializer",
    ->(v, _) { MESSAGE_SERIALIZER.dump(v) },
    ->(bytes) { MESSAGE_SERIALIZER.load(bytes) }
  )
}

STREAM_FACTORIES = {
  "native" => MessagePack::DefaultFactory,
  "timestamp" => timestamp_factory,
  "extensions" => factory,
  "error" => factory(:error),
  "fallback" => factory(:fallback)
}

class ChunkIO
  def initialize(chunks)
    @chunks = chunks.map { |chunk| [chunk].pack("H*") }
  end

  def read(length, buffer = nil)
    return nil if @chunks.empty?
    chunk = @chunks.shift
    @chunks.unshift(chunk.byteslice(length..)) if chunk.bytesize > length
    chunk = chunk.byteslice(0, length)
    buffer ? buffer.replace(chunk) : chunk
  end
end

def stream(spec)
  options = spec["opts"].to_h { |name| [name.to_sym, true] }
  factory = STREAM_FACTORIES.fetch(spec["factory"])
  unpacker = spec["io"] ? factory.unpacker(ChunkIO.new(spec["io"]), **options) : factory.unpacker(**options)
  spec["ops"].map do |op, bytes|
    each = []
    begin
      value =
        case op
        when "feed" then unpacker.feed([bytes].pack("H*")) && nil
        when "each" then unpacker.each { |object| each << describe(object) } && nil
        when "reset" then unpacker.reset && nil
        else unpacker.public_send(op)
        end
      frozen = spec["opts"].include?("freeze") && [Array, Hash].include?(value.class)
      ["ok", describe(value), *each, *([value.frozen?.to_s] if frozen)]
    rescue StandardError, SystemStackError => e
      raised = error(op, e)
      ["raise", raised["class"], raised["message"], *each]
    end
  end
end

def error(phase, e)
  { "phase" => phase, "class" => e.class.name, "message" => e.message.dup.force_encoding("UTF-8").scrub }
end

def attempt(result, phase)
  yield
rescue StandardError, SystemStackError, SystemExit => e
  result["error"] = error(phase, e)
  nil
end

def run(input)
  ActiveSupport::TimeZone.instance_variable_set(:@lazy_zones_map, Concurrent::Map.new)
  input = { "surface" => "native", "spec" => input } if input.key?("t")
  spec = input["spec"]
  if spec["t"] == "stream"
    return { "msgpack" => MessagePack::VERSION, "loaded" => JSON.generate(stream(spec), max_nesting: false) }
  end
  surface = SURFACES.fetch(input["surface"])
  result = { "msgpack" => MessagePack::VERSION, "factory" => surface.factory }

  if spec["t"] == "packed"
    bytes = [spec["bytes"]].pack("H*")
  else
    value = attempt(result, "build") { build(spec) }
    return result if result["error"]
    result["built"] = JSON.generate(describe(value), max_nesting: false)
    bytes = attempt(result, "dump") { surface.dump.(value, spec) }
    return result if result["error"]
  end
  result["bytes"] = [bytes].pack("m0")

  loaded = attempt(result, "load") { surface.load.(bytes.dup) }
  return result if result["error"]
  result["loaded"] = JSON.generate(describe(loaded), max_nesting: false)
  repacked = attempt(result, "reload") { surface.dump.(loaded, spec) }
  result["repacked"] = [repacked].pack("m0") if repacked && repacked != bytes
  result
end

if $PROGRAM_NAME == __FILE__
  $stdin.set_encoding(Encoding::UTF_8)
  $stdout.sync = true
  while (line = $stdin.gets)
    result =
      begin
        run(JSON.parse(line, max_nesting: false))
      rescue StandardError, SystemStackError => e
        { "error" => error("oracle", e) }
      end
    $stdout.write(JSON.generate(result, max_nesting: false) << "\n")
  end
end
