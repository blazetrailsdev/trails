# Ruby half of compat-fuzz: reads {rb, setup, cases, iterations} as JSON on stdin,
# writes {results, ns_per_op, ruby_version} as JSON on stdout.
require "json"
require "base64"

$VERBOSE = nil
Encoding.default_external = Encoding::UTF_8
Encoding.default_internal = nil

$structs = {}

def decode(w)
  case w["t"]
  when "nil" then nil
  when "bool" then w["v"]
  when "int" then Integer(w["v"])
  when "float"
    case w["v"]
    when "NaN" then Float::NAN
    when "Infinity" then Float::INFINITY
    when "-Infinity" then -Float::INFINITY
    else Float(w["v"])
    end
  when "str" then w["v"].dup
  when "sym" then w["v"].to_sym
  when "bytes" then Base64.strict_decode64(w["v"]).b
  when "arr" then w["v"].map { |x| decode(x) }
  when "hash" then w["v"].to_h { |k, v| [decode(k), decode(v)] }
  when "range" then Range.new(decode(w["b"]), decode(w["e"]), w["x"])
  when "set" then Set.new(w["v"].map { |x| decode(x) })
  when "rational" then Rational(Integer(w["n"]), Integer(w["d"]))
  when "complex" then Complex.rect(decode(w["re"]), decode(w["im"]))
  when "bigdec"
    require "bigdecimal"
    BigDecimal(w["v"])
  when "struct"
    $structs[w["m"]] ||= Struct.new(*w["m"].map(&:to_sym))
    $structs[w["m"]].new(*w["v"].map { |x| decode(x) })
  else raise "cannot decode #{w["t"]}"
  end
end

def encode(x)
  case x
  when nil then { t: "nil" }
  when true, false then { t: "bool", v: x }
  when Integer then { t: "int", v: x.to_s }
  when Float
    v = x.nan? ? "NaN" : x.infinite? ? (x > 0 ? "Infinity" : "-Infinity") : x.to_s
    { t: "float", v: v }
  when String
    x.encoding == Encoding::BINARY ? { t: "bytes", v: Base64.strict_encode64(x) } : { t: "str", v: x.dup.force_encoding("UTF-8").scrub }
  when Symbol then { t: "sym", v: x.to_s }
  when Array then { t: "arr", v: x.map { |e| encode(e) } }
  when Hash then { t: "hash", v: x.map { |k, v| [encode(k), encode(v)] } }
  when Range then { t: "range", b: encode(x.begin), e: encode(x.end), x: x.exclude_end? }
  when Set then { t: "set", v: x.map { |e| encode(e) } }
  when Rational then { t: "rational", n: x.numerator.to_s, d: x.denominator.to_s }
  when Complex then { t: "complex", re: encode(x.real), im: encode(x.imaginary) }
  when Struct then { t: "struct", m: x.members.map(&:to_s), v: x.to_a.map { |e| encode(e) } }
  else
    defined?(BigDecimal) && x.is_a?(BigDecimal) ? { t: "bigdec", v: x.to_s } : { t: "obj", v: x.inspect }
  end
end

input = JSON.parse($stdin.read.force_encoding("UTF-8"))
eval(input["setup"]) if input["setup"]
fn = eval(input["rb"])
cases = input["cases"].map { |c| c.map { |w| decode(w) } }

results = cases.map do |args|
  begin
    r = fn.call(*args.map { |a| a.is_a?(String) ? a.dup : a })
    { ok: true, inspect: r.inspect.dup.force_encoding("UTF-8").scrub, wire: encode(r) }
  rescue Exception => e
    { ok: false, error_class: e.class.name, error_message: e.message.dup.force_encoding("UTF-8").scrub }
  end
end

ns = nil
iters = input["iterations"].to_i
if iters > 0
  run = ->(n) { n.times { cases.each { |args| begin; fn.call(*args); rescue Exception; end } } }
  run.(1 + iters / 10)
  t0 = Process.clock_gettime(Process::CLOCK_MONOTONIC, :nanosecond)
  run.(iters)
  ns = (Process.clock_gettime(Process::CLOCK_MONOTONIC, :nanosecond) - t0).to_f / (iters * cases.size)
end

$stdout.write(JSON.generate({ results: results, ns_per_op: ns, ruby_version: RUBY_DESCRIPTION }))
