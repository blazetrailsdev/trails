#!/usr/bin/env ruby
# frozen_string_literal: true

# Extracts the public API surface from Rails source using Ripper.
# Outputs output/rails-api.json

require "ripper"
require "json"
require "pathname"
require "time"
require "fileutils"
require "set"
require "digest"
require "date"
require_relative "../extraction-cache"

SCRIPT_DIR = File.dirname(__FILE__)
PARITY_OUTPUT_DIR = ENV.fetch("PARITY_OUTPUT_DIR", "")
OUTPUT_DIR = ENV.fetch("API_COMPARE_OUTPUT_DIR") do
  PARITY_OUTPUT_DIR.empty? ? File.join(SCRIPT_DIR, "output") : File.join(PARITY_OUTPUT_DIR, "api-compare")
end

# Content hash of this extractor, stamped into every manifest header
# (`extractorHash`). The cross-version drift report (drift.ts) compares the
# pinned base and the freshly-extracted target on this value; a mismatch means
# the two were built by different extractor versions, so their diff would
# conflate extractor-version drift with real Rails drift. Content-keyed (not
# mtime) so it's stable across worktrees and re-clones.
EXTRACTOR_HASH = Digest::SHA256.hexdigest(File.read(__FILE__))[0, 16]

# PACKAGE_DIRS is fed by the caller via LIB_PATHS_JSON (a JSON map of
# {package_name: absolute_lib_dir}) — built from vendor/sources.ts by
# `vendor:fetch --print-lib-paths`. This Ruby script no longer carries
# a parallel package table that drifts from the registry; adding a source
# with compareApi !== false in vendor/sources.ts feeds through automatically.
# The env-dependent setup and the auto-run at the bottom are guarded by
# `__FILE__ == $PROGRAM_NAME` so the file can be `require`d from a unit test
# (extract-ruby-api.test.ts) to exercise ApiExtractor directly without the
# LIB_PATHS_JSON/LOCKFILE_PATH env vars or kicking off a full manifest build.
# The files a manifest is current against: the lockfile and any `sources.ts` beside
# it (LOCKFILE_PATH, set wherever the config vendors sources), the
# `parity.config.ts` whose packages fed LIB_PATHS_JSON (PARITY_CONFIG_PATH)
# with the `packages/*/parity.config.ts`, `examples/*/parity.config.ts` and
# `examples/*/packages/*/parity.config.ts` it collects,
# the resolvers that built the paths, and this extractor.
def ruby_api_inputs
  inputs = []
  if (lockfile = ENV["LOCKFILE_PATH"])
    inputs << lockfile
    sources = File.join(File.dirname(lockfile), "sources.ts")
    inputs << sources if File.file?(sources)
  end
  if (config = ENV["PARITY_CONFIG_PATH"])
    inputs << config
    root = File.dirname(config)
    inputs.concat(
      Dir.glob(File.join(root, "packages/*/parity.config.ts"))
        .sort_by { |f| File.basename(File.dirname(f)) },
    )
    Dir.glob(File.join(root, "examples/*/")).sort.each do |app|
      app = app.chomp("/")
      inputs.concat(
        [File.join(app, "parity.config.ts"), *Dir.glob(File.join(app, "packages/*/parity.config.ts")).sort]
          .select { |f| File.file?(f) },
      )
    end
  end
  inputs << File.expand_path("../vendored-sources.ts", __dir__) << File.expand_path("../extraction-cache.rb", __dir__) << __FILE__
end

# The package `parity.config.ts` files among `ruby_api_inputs`, relative to the
# root config's directory: recorded in the manifest as `packageConfigs`, so a
# freshness gate sees a config that was deleted, which no mtime can show.
def ruby_api_package_configs
  config = ENV["PARITY_CONFIG_PATH"]
  return [] unless config

  root = File.dirname(config)
  ruby_api_inputs.select { |f| File.basename(f) == "parity.config.ts" && f != config }
                 .map { |f| f.delete_prefix("#{root}/") }
end

# The `packageConfigs` a manifest at `output_path` was built from, read from
# its header without parsing the package tables; nil when it records none.
def recorded_package_configs(output_path)
  header = +""
  File.foreach(output_path) do |line|
    break if line.start_with?('  "packages":')
    header << line
  end
  JSON.parse(header.sub(/,\s*\z/, "") + "}")["packageConfigs"]
rescue JSON::ParserError, SystemCallError
  nil
end

# The mtime gate: the output is newer than every input, and was built from the
# same set of package configs.
def ruby_api_output_fresh?(output_path)
  inputs = ruby_api_inputs
  File.exist?(output_path) &&
    inputs.all? { |f| File.exist?(f) && File.mtime(output_path) >= File.mtime(f) } &&
    recorded_package_configs(output_path) == ruby_api_package_configs
end

if __FILE__ == $PROGRAM_NAME
  LIB_PATHS_JSON = ENV.fetch("LIB_PATHS_JSON") do
    abort "extract-ruby-api.rb: LIB_PATHS_JSON env var not set. Caller must export " \
          "it via `LIB_PATHS_JSON=$(pnpm --silent vendor:fetch --print-lib-paths)`."
  end
  PACKAGE_DIRS =
    begin
      parsed = JSON.parse(LIB_PATHS_JSON)
      unless parsed.is_a?(Hash) && parsed.values.all? { |v| v.is_a?(String) }
        abort "extract-ruby-api.rb: LIB_PATHS_JSON must be a JSON object of " \
              "{string: string}; got #{parsed.class}. Re-run vendor:fetch --print-lib-paths."
      end
      parsed
    rescue JSON::ParserError => e
      abort "extract-ruby-api.rb: LIB_PATHS_JSON is not valid JSON (#{e.message}). " \
            "If you set it manually, re-run via `LIB_PATHS_JSON=$(pnpm --silent vendor:fetch --print-lib-paths)`."
    end

  # A package's top-level entry file (`activerecord/lib/arel.rb`), declared by
  # `libEntryFile` in vendor/sources.ts and fed here the same way PACKAGE_DIRS
  # is. `libPath` names a DIRECTORY, so the gem's own entry file sits outside
  # the `**/*.rb` glob and is invisible without this (RFC 0126). Optional: a
  # package that declares none simply has no entry.
  PACKAGE_ENTRY_FILES =
    begin
      parsed = JSON.parse(ENV.fetch("LIB_ENTRY_FILES_JSON", "{}"))
      unless parsed.is_a?(Hash) && parsed.values.all? { |v| v.is_a?(String) }
        abort "extract-ruby-api.rb: LIB_ENTRY_FILES_JSON must be a JSON object of " \
              "{string: string}; got #{parsed.class}. Re-run vendor:fetch --print-lib-entry-files."
      end
      parsed
    rescue JSON::ParserError => e
      abort "extract-ruby-api.rb: LIB_ENTRY_FILES_JSON is not valid JSON (#{e.message}). " \
            "If you set it manually, re-run via `LIB_ENTRY_FILES_JSON=$(pnpm --silent vendor:fetch --print-lib-entry-files)`."
    end

  # A package's `extraLibPaths` (vendor/sources.ts): further lib roots whose
  # files map onto the same TS src as PACKAGE_DIRS' — an engine's
  # `app/models/<gem>/`. Optional, like PACKAGE_ENTRY_FILES.
  PACKAGE_EXTRA_DIRS =
    begin
      parsed = JSON.parse(ENV.fetch("LIB_EXTRA_PATHS_JSON", "{}"))
      unless parsed.is_a?(Hash) && parsed.values.all? { |v| v.is_a?(Array) && v.all?(String) }
        abort "extract-ruby-api.rb: LIB_EXTRA_PATHS_JSON must be a JSON object of " \
              "{string: [string]}; got #{parsed.class}. Re-run vendor:fetch --print-lib-extra-paths."
      end
      parsed
    rescue JSON::ParserError => e
      abort "extract-ruby-api.rb: LIB_EXTRA_PATHS_JSON is not valid JSON (#{e.message})."
    end

  # Cache gate: invalidate on (a) a re-fetch (lockfile mtime bumped), (b) a
  # registry edit (sources.ts mtime bumped — covers compareApi flips, libPath
  # edits, source add/remove), or (c) an extractor edit (this script's mtime
  # bumped — a `git pull` that changes the output shape, e.g. emitting new param
  # kinds, sets its mtime past a stale manifest). This is the Ruby counterpart of
  # the TS extractor's SCHEMA_VERSION bump. The output is current only when it's
  # newer than ALL THREE signals; `API_COMPARE_FORCE=1` always regenerates.
  #
  # RUBY_API_OUTPUT_PATH overrides the destination (the cross-version drift
  # report, drift.ts, writes output/rails-api@<ref>.json for an off-pin ref).
  # A custom destination always regenerates — its mtime can't be reasoned about
  # against the canonical lockfile — so the gate is skipped when it's set.
  output_path = ENV.fetch("RUBY_API_OUTPUT_PATH", File.join(OUTPUT_DIR, "rails-api.json"))
  if !ENV.key?("RUBY_API_OUTPUT_PATH") && ENV["API_COMPARE_FORCE"] != "1" && ruby_api_output_fresh?(output_path)
    puts "Rails manifest #{output_path} is up to date (set API_COMPARE_FORCE=1 to regenerate)"
    exit 0
  end
end

# ---- Param extraction from Ripper AST ----

def extract_params(params_node, opener_at = nil)
  return [] if params_node.nil?
  return [] unless params_node.is_a?(Array) && params_node[0] == :params

  result = []

  # params node structure:
  # [:params, required, optional, rest, post_required, keywords, keyword_rest, block]
  _, required, optional, rest, post_required, keywords, keyword_rest, block = params_node

  # Required params
  (required || []).each do |p|
    name = ident_name(p)
    result << { name: name, kind: "required" } if name
  end

  # Optional params (with defaults)
  (optional || []).each do |p|
    if p.is_a?(Array) && p.length >= 2
      name = ident_name(p[0])
      if name
        entry = { name: name, kind: "optional", default: "..." }
        lit = literal_value(p[1], opener_at)
        entry[:literal] = lit if lit
        result << entry
      end
    end
  end

  # Rest param (*args)
  if rest && rest != 0
    name = ident_name(rest)
    name = "*" if name.nil?
    result << { name: name, kind: "rest" }
  end

  # Post-splat required params: `def m(*args, value)` — `value` is required.
  # Emitted after the rest param to preserve source order.
  (post_required || []).each do |p|
    name = ident_name(p)
    result << { name: name, kind: "required" } if name
  end

  # Keyword params
  (keywords || []).each do |kw|
    if kw.is_a?(Array) && kw.length >= 2
      name = ident_name(kw[0])
      if name
        # kw[1] is nil for required keywords, non-nil for optional
        if kw[1].nil? || kw[1] == false
          result << { name: name.chomp(":"), kind: "keyword" }
        else
          entry = { name: name.chomp(":"), kind: "keyword", default: "..." }
          lit = literal_value(kw[1], opener_at)
          entry[:literal] = lit if lit
          result << entry
        end
      end
    end
  end

  # Keyword rest (**opts)
  if keyword_rest && keyword_rest != 0
    name = ident_name(keyword_rest)
    name = "**" if name.nil?
    result << { name: name, kind: "keyword_rest" }
  end

  # Block param (&block)
  if block && block != 0
    name = ident_name(block)
    name = "&block" if name.nil?
    result << { name: name, kind: "block" }
  end

  result
end

def ident_name(node)
  return nil if node.nil?
  return node if node.is_a?(String)
  if node.is_a?(Array)
    return node[1] if node[0] == :@ident
    return node[1] if node[0] == :@label
    # For rest params: [:rest_param, [:@ident, "args", [line, col]]]
    if [:rest_param, :blockarg, :kwrest_param].include?(node[0])
      return ident_name(node[1])
    end
  end
  nil
end

# Names a body tests against the Symbol class — `Symbol === format`,
# `format.is_a?(Symbol)`, `format.kind_of?(Symbol)`. A Symbol default on such a
# param is a discriminator: the Symbol branch is control flow the port has to
# keep, so its TS spelling must carry the leading colon (CLAUDE.md, "Symbols vs
# strings"). See I18n::Backend::Base#localize, i18n/lib/i18n/backend/base.rb:83.
def symbol_discriminated_names(node, names = [])
  return names unless node.is_a?(Array)
  if node[0] == :binary && node[2] == :=== && const_name(node[1]) == "Symbol"
    nm = node[3].is_a?(Array) && node[3][0] == :var_ref ? ident_name(node[3][1]) : nil
    names << nm if nm
  end
  if node[0] == :method_add_arg
    call = node[1]
    meth = call.is_a?(Array) && call[0] == :call ? ident_name(call[3]) : nil
    if %w[is_a? kind_of?].include?(meth) && arg_const_names(node[2]).include?("Symbol")
      recv = call[1]
      nm = recv.is_a?(Array) && recv[0] == :var_ref ? ident_name(recv[1]) : nil
      names << nm if nm
    end
  end
  node.each { |child| symbol_discriminated_names(child, names) }
  names
end

# Does the body reach the caller's block — `yield`, or a `block_given?` test?
# Neither declares a parameter, so a `&block`-less method taking a block is
# invisible to the params gate (RFC 0156, block-params.ts). A nested `def`
# yields to its own caller, so it is not descended into.
def body_takes_block?(node)
  return false unless node.is_a?(Array)
  return true if node[0] == :yield || node[0] == :yield0
  return true if %i[vcall fcall].include?(node[0]) && ident_name(node[1]) == "block_given?"
  return false if node[0] == :def || node[0] == :defs
  node.any? { |child| body_takes_block?(child) }
end

def mark_symbol_discriminated(params, body)
  names = symbol_discriminated_names(body)
  return if names.empty?
  params.each { |p| p[:symbolDiscriminated] = true if names.include?(p[:name]) }
end

def const_name(node)
  return nil unless node.is_a?(Array)
  return node[1] if node[0] == :@const
  node[0] == :var_ref ? const_name(node[1]) : nil
end

def arg_const_names(args)
  return [] unless args.is_a?(Array)
  args.flat_map { |child| child.is_a?(Array) ? [const_name(child)] + arg_const_names(child) : [] }.compact
end

# Normalized body digest for source-hash pinning (RFC 0025). Hashes the def
# BODY sexp only (not the surrounding class), with scanner-token positions
# stripped, so the digest is insensitive to indentation, blank lines, and
# comments (Ripper.sexp already drops comments and whitespace — only the
# `[lineno, column]` position tuples encode layout). A change to the code the
# body actually runs changes the digest; pure formatting/comment churn does
# not. See body-pins.ts / lint-body-pins.ts for the pin lifecycle.
def strip_sexp_positions(node)
  return node unless node.is_a?(Array)
  # Scanner-token position tuple: [Integer, Integer]. Replace with a stable
  # placeholder so its removal can't collapse two structurally distinct sexps.
  return :_pos if node.length == 2 && node[0].is_a?(Integer) && node[1].is_a?(Integer)
  node.map { |child| strip_sexp_positions(child) }
end

INLINED_HOOKS = %w[initialize new].freeze
VENDOR_ROOT = ENV.fetch("VENDOR_ROOT") { File.expand_path("../../../../vendor", __dir__) }

class DefEndLines < Ripper
  attr_reader :ends

  def initialize(*)
    super
    @ends = {}
    @starts = []
  end

  def on_kw(tok)
    @starts << lineno if tok == "def"
    tok
  end

  def on_def(*)
    @ends[@starts.pop] = lineno
  end
  alias on_defs on_def
end

def body_digest(body)
  return nil if body.nil?
  Digest::SHA256.hexdigest(strip_sexp_positions(body).inspect)[0, 16]
end

# Classify a default-value or constant-RHS node as a literal {kind:, value:};
# {kind: "expr"} for non-literals (calls, refs, lambdas), nil when no node.
def literal_value(node, opener_at = nil)
  return nil if node.nil?
  return { kind: "expr" } unless node.is_a?(Array)
  case node[0]
  when :@int
    { kind: "int", value: node[1] }
  when :@float
    { kind: "float", value: node[1] }
  when :string_literal
    val = string_literal_value(node)
    return { kind: "expr" } if val.nil?
    lit = { kind: "string", value: val }
    opener = val.include?("\\") && opener_at ? opener_at.call(node.dig(1, 1, 2)) : nil
    lit[:opener] = opener if opener && raw_string_opener?(opener)
    lit
  when :symbol_literal
    inner = node[1]
    name = inner.is_a?(Array) && inner[0] == :symbol ? ident_name(inner[1]) : nil
    name ? { kind: "symbol", value: name } : { kind: "expr" }
  when :var_ref, :var_field
    kw = node[1]
    if kw.is_a?(Array) && kw[0] == :@kw && %w[true false nil].include?(kw[1])
      kw[1] == "nil" ? { kind: "nil" } : { kind: "bool", value: kw[1] == "true" }
    else
      { kind: "expr" }
    end
  when :array
    node[1].nil? ? { kind: "array" } : { kind: "expr" }
  when :hash
    node[1].nil? ? { kind: "hash" } : { kind: "expr" }
  when :unary
    # Ripper splits a negative literal `-1` into `[:unary, :-@, [:@int, "1"]]`.
    # Fold the negation back into the numeric value; anything else stays expr.
    op = node[1]
    inner = node[2]
    if op == :-@ && inner.is_a?(Array) && [:@int, :@float].include?(inner[0])
      { kind: inner[0] == :@int ? "int" : "float", value: "-#{inner[1]}" }
    else
      { kind: "expr" }
    end
  else
    { kind: "expr" }
  end
end

# Plain (non-interpolated) string literal value, or nil when interpolated.
def string_literal_value(node)
  content = node[1]
  return "" unless content.is_a?(Array) && content[0] == :string_content
  str = +""
  content[1..].each do |part|
    return nil unless part.is_a?(Array) && part[0] == :@tstring_content
    str << part[1]
  end
  str
end

def raw_string_opener?(opener)
  opener == "'" || opener.start_with?("%q") || opener.start_with?("%s") ||
    (opener.start_with?("<<") && opener.include?("'"))
end

# ---- Dependency detection patterns ----
# Each entry maps a dependency name to the constants and identifiers that
# indicate usage. Adding a new dependency is just adding a new key here.
DEPENDENCY_PATTERNS = {
  "arel" => {
    constants: %w[Arel].to_set,
    identifiers: %w[arel_table arel_attribute resolve_arel_attribute arel_column].to_set,
  },
  "activemodel" => {
    constants: %w[ActiveModel].to_set,
    identifiers: Set.new,
  },
  "activesupport" => {
    constants: %w[ActiveSupport].to_set,
    identifiers: Set.new,
  },
}

# ---- AST walker ----

class ApiExtractor
  attr_reader :classes, :modules, :file_constants, :file_hash_keys, :hook_mixins, :load_hook_targets

  def initialize
    @in_on_load = 0
    @hook_mixins = []
    @load_hook_targets = {}
    @in_concern_included = 0
    @classes = {}
    @modules = {}
    # rel_path → { CONST_NAME => literal_value }. Non-literal RHSs (hashes with
    # content, regexps, procs, `Struct.new`) are recorded as {kind: "expr"} so
    # the map is a complete declared-constant *name* index for extra-surface
    # scoring; the literal-value diff (compare.ts) skips "expr" on either side.
    @file_constants = {}
    # rel_path → Set of constant names whose RHS is an Array or Hash LITERAL,
    # whatever its elements are (see collection_constant_receiver?).
    @file_collection_constants = {}
    # rel_path → Set of constant names whose RHS is a Hash LITERAL — the Hash
    # half of @file_collection_constants, which conflates the two (see
    # receiver_kind: `MIME_TYPES.fetch` is provably `Hash#fetch`).
    @file_hash_constants = {}
    @hash_ivars = Set.new
    @array_ivars = Set.new
    # rel_path → Set of Ruby Hash KEY names declared in that file: the literal
    # keys of a Hash-constant assignment (`PARSING`, xml_mini.rb:67-88) and the
    # Symbol keys an options hash is read by in a method body (`@options.fetch(
    # :escape_html_entities, …)`, json/encoding.rb:62). A key is a Ruby-side
    # NAME even though it is not a declaration, so a faithful port spelling it
    # as an object-literal key or an options-interface field is not invented
    # surface — extra-surface unions this pool into the file's allowed set.
    @file_hash_keys = {}
    # >0 while walking the body of a `module_eval` / `class_eval` /
    # `Module.new` block, where `self` is a Ruby Module (see
    # module_eval_self_call?).
    @module_eval_depth = 0
    # The named-capture locals bound by the method body currently being walked
    # (see named_capture_locals).
    @capture_locals = Set.new
    # call name => Set of receiver kinds seen at its sites in the method body
    # currently being walked (see receiver_kind).
    @call_receivers = {}
    # The locals of that body that are provably a Hash (see hash_typed_locals).
    @hash_locals = Set.new
    @namespace_stack = []
    @visibility_stack = [:public]
    @local_constants_stack = [{}]
    # Tracks whether the current module-scope is under a bare `module_function`
    # directive. Methods defined after such a directive become Ruby module
    # methods (callable as `Mod.foo`) and *private* instance methods on
    # includers. For api-compare purposes we record them as classMethods only:
    # the TS port exposes them as module-level exports, and propagating them
    # as instance methods of every `include`r drowns hosts like
    # `Rack::ContentLength` in 30+ phantom misses.
    @module_function_stack = [false]
    # The `attr_reader`/`attr_writer`/`attr_accessor` names declared on the
    # class body currently being walked, innermost last. See
    # collect_attr_declarations / attr_reader_read?.
    @attr_names_stack = [Set.new]
    # `VALID_OPTIONS`-named symbol arrays per class FQN, expanded when a method
    # body passes the constant to `assert_valid_keys`. See collect_option_keys.
    @const_symbol_arrays = {}
    @const_symbol_hash_keys = {}
    # `include`/`extend` statements grouped per statement, keyed [fqn, :includes]
    # / [fqn, :extends]. The flat `info[:includes]` the manifest emits loses
    # statement boundaries, but Ruby's ancestor order needs them: a LATER
    # `include` beats an earlier one, while within one `include A, B` the FIRST
    # argument wins. Internal only — never emitted. See ancestor_methods.
    @include_groups = {}
    # When true we're scanning a top-level umbrella file (e.g. action_dispatch.rb)
    # one level above libPath for its class, module and constant declarations.
    # Methods, accessors and every other command in it are skipped. See
    # scan_umbrella_file.
    @scanning_umbrella = false
    # `CONST.each` codegen loops whose constant was not yet known when the
    # reader was walked. The extractor is single-pass over a package's files
    # sorted by path, so `encryption/configurable.rb:16`'s loop over
    # `Context::PROPERTIES` (declared at `encryption/context.rb:13`) sees an
    # empty member list — "configurable" sorts before "context". Replayed by
    # resolve_pending_const_loops! once every file has been seen. >0 while
    # that pass is running, so a loop whose constant is STILL unresolvable is
    # dropped rather than parked again for nobody to replay.
    @pending_const_loops = []
    @const_word_arrays = {}
    @replaying_const_loops = false
  end

  # Options-hash reads where only the FIRST symbol arg is the key
  # (`options.fetch(:k, default)`).
  OPTION_READER_METHODS = %w[fetch delete key? has_key? include? member?].to_set

  STRING_OPENER_TOKENS = %i[
    on_tstring_beg on_qwords_beg on_words_beg on_qsymbols_beg on_symbols_beg on_backtick
  ].freeze

  def string_opener_at(pos)
    @string_openers ||= lex_string_openers
    @string_openers[pos]
  end

  def lex_string_openers
    openers = {}
    stack = []
    heredocs = []
    Ripper.lex(@source).each do |pos, type, tok|
      case type
      when *STRING_OPENER_TOKENS then stack.push(tok)
      when :on_symbeg then stack.push(tok) if tok.length > 1
      when :on_tstring_end then stack.pop
      when :on_heredoc_beg then heredocs.push(tok)
      when :on_heredoc_end then heredocs.shift
      when :on_tstring_content then openers[pos] = stack.last || heredocs.first
      end
    end
    openers
  end

  def process_file(filepath, package_root)
    source = File.read(filepath)
    @source_lines = source.lines
    @source = source
    @string_openers = nil
    @def_end_lines = nil
    @vendor_file = filepath.start_with?("#{VENDOR_ROOT}/") ? filepath.delete_prefix("#{VENDOR_ROOT}/") : nil
    sexp = Ripper.sexp(source)
    return unless sexp

    rel_path = Pathname.new(filepath).relative_path_from(Pathname.new(package_root)).to_s

    # `# :doc:` is Rails' RDoc directive that documents an otherwise-private
    # method as public API (e.g. controller hooks like `cookies`,
    # `verify_authenticity_token`).
    @current_doc_lines = Set.new
    source.each_line.with_index(1) do |line, number|
      @current_doc_lines << number if line =~ /^\s*def\s+(?:self\.)?[\w_!?=]+.*#\s*:doc:/
    end

    @current_file = rel_path
    @current_line = 0
    @local_constants_stack = [{}]
    @defines_fail = source.match?(/^\s*def\s+(?:self\.)?fail\b/)
    ivar_kinds = typed_ivars(sexp)
    ivar_kinds.clear if ivar_kinds.keys.any? { |_owner, name| name == "*" }
    kinds_by_name = ivar_kinds.group_by { |(_owner, *name), _kind| name }.transform_values { |rows| rows.map(&:last).uniq }
    ivar_kinds.reject! { |(_owner, *name), _kind| kinds_by_name[name].size > 1 }
    @hash_ivars = ivar_kinds.select { |_key, kind| kind == "hash" }.keys.to_set
    @array_ivars = ivar_kinds.select { |_key, kind| kind == "array" }.keys.to_set
    walk(sexp)

    # Handle dynamic class creation via const_set:
    #   %w{ Foo Bar }.each { |name| const_set(name, Class.new(Superclass)) }
    # Skipped for umbrella scans — only singleton config is harvested there.
    extract_const_set_classes(source) unless @scanning_umbrella
  end

  # Scan a top-level umbrella file (e.g. `lib/action_dispatch.rb`, one level
  # above the package's libPath and therefore never reached by the `**/*.rb`
  # glob) for the classes, modules and constants it declares. Its methods are
  # not harvested.
  #
  # A gem whose entry file defines real methods declares it as `libEntryFile`
  # in vendor/sources.ts instead, and is walked by process_file like any other
  # package file.
  def scan_umbrella_file(filepath, package_root)
    @scanning_umbrella = true
    process_file(filepath, package_root)
  ensure
    @scanning_umbrella = false
  end

  def extract_const_set_classes(source)
    lines = source.lines

    lines.each_with_index do |line, idx|
      next unless line =~ /const_set\s*\(?[^,]+,\s*Class\.new\((\w+)\)/
      superclass = $1
      const_set_indent = line[/^\s*/].length

      # Find the %w{} list by scanning backwards and collecting lines
      names = []
      (0..idx).reverse_each do |i|

        if lines[i] =~ /%w[\{\[\(]/
          collected = lines[i..idx].join
          if collected =~ /%w[\{\[\(]([\w\s]+)[\}\]\)]/
            names = $1.strip.split(/\s+/)
          end
          break
        end
      end
      next if names.empty?

      # Determine enclosing namespace from module declarations only.
      # Find the indentation of the first class declaration to exclude
      # modules that are nested inside classes.
      first_class_indent = const_set_indent
      (0...idx).each do |i|
        if lines[i] =~ /^(\s*)class\s/
          first_class_indent = [$1.length, first_class_indent].min
          break
        end
      end

      namespace_parts = []
      (0...idx).each do |i|

        if lines[i] =~ /^(\s*)module\s+([\w:]+)/
          decl_indent = $1.length
          if decl_indent < first_class_indent
            $2.split("::").each { |part| namespace_parts << part }
          end
        end
      end

      fqn_prefix = namespace_parts.join("::")

      names.each do |name|
        class_fqn = fqn_prefix.empty? ? name : "#{fqn_prefix}::#{name}"
        @classes[class_fqn] ||= new_class_info(name, class_fqn)
        @classes[class_fqn][:superclass] = superclass if superclass
      end
    end
  end

  private

  def current_fqn
    @namespace_stack.join("::")
  end

  def current_visibility
    @visibility_stack.last || :public
  end

  def walk(node)
    return unless node.is_a?(Array)

    # Track the source line of the construct being visited so every recorded
    # method carries a position. Without it `class << self` blocks placed above
    # the instance methods (e.g. active_model/attribute.rb:7-24) can't be
    # interleaved back into Rails source order by manifest consumers.
    #
    # INVARIANT: a recorder must read `@current_line` BEFORE walking children.
    # This is set on the way IN and never restored on the way OUT, so after a
    # nested walk it holds the deepest line last visited, not the line of the
    # construct being recorded. Every recorder today satisfies this (process_def
    # /process_defs use non-walking helpers for deps/calls/digest; the
    # process_command and method_add_block codegen recorders all fire before
    # descending) — keep it that way, or capture the line into a local first.
    line = first_line(node)
    @current_line = line if line
    record_class_body_ivar(node) if %i[assign opassign].include?(node[0])
    record_local_constant(node) if %i[assign opassign].include?(node[0])

    case node[0]
    when :module
      process_module(node)
    when :class
      process_class(node)
    when :def
      process_def(node)
    when :defs
      process_defs(node)
    when :alias
      process_alias(node)
    when :command
      process_command(node)
    when :command_call
      record_load_hook_target(node)
      process_command(node)
    when :fcall
      process_fcall(node)
    when :vcall
      process_vcall(node)
    when :method_add_arg
      maybe_record_hash_const_update(node)
      process_method_add_arg(node)
    when ->(type) { type == :method_add_block && puma_plugin_create?(node[1]) }
      process_puma_plugin(node)
    when :method_add_block
      # `CONST.each do |x| … class_eval "def #{x}…" end` enumerable codegen
      # (e.g. relation/query_methods.rb's VALUE_METHODS loop). Falls through to
      # the generic child-walk when it isn't a recognized codegen loop so normal
      # blocks (`included do … end`, `scope :x do … end`) keep working.
      #
      # `define_method`/`alias_method` metaprogramming is recorded alongside:
      # the literal-name form here, and the loop-unrolled interpolated form via
      # process_each_metaprogramming. Both leave the generic descent intact.
      process_each_metaprogramming(node)
      process_with_options_forwards(node)
      # When the call part is a recorded `define_method`, descend into the block
      # only: re-walking the call would reach process_method_add_arg's
      # define_method arm and record the same method a second time.
      consumed_call = process_define_method_block(node)
      process_each_include(node)
      if concern_class_methods_block?(node) && @modules.key?(current_fqn)
        process_concern_class_methods(node)
      elsif !process_each_codegen(node)
        on_load = on_load_block?(node)
        if on_load
          @in_on_load += 1
          (@on_load_hooks ||= []) << on_load_hook_name(node[1])
        end
        included_target = concern_included_block?(node) ? (@modules[current_fqn]) : nil
        included_mark = included_target && included_target[:classMethods].length
        @in_concern_included += 1 if included_target
        (consumed_call ? [node[2]] : node).each { |child| walk(child) if child.is_a?(Array) }
        @in_concern_included -= 1 if included_target
        if included_target
          included_target[:classMethods][included_mark..].each { |m| m[:included] = true }
        end
        if on_load
          @in_on_load -= 1
          @on_load_hooks.pop
        end
      end
    when :sclass
      process_sclass(node)
    when :do_block, :brace_block
      walk_block(node)
    when :massign
      each_massign_target(node[1]) { |name| @local_constants_stack.last[name] = nil }
      record_massign_constants(node[1])
      node.each { |child| walk(child) if child.is_a?(Array) }
    when :assign
      # Handle `CONST = Struct.new(...) do ... end` — methods defined in the
      # block belong to the struct, not to the enclosing module.
      lhs, rhs = node[1], node[2]
      maybe_record_valid_options(lhs, rhs)
      maybe_record_constant(lhs, rhs)
      maybe_record_module_list(lhs, rhs)
      # Only enter the struct-class path when:
      #   lhs = [:var_field, [:@const, "Name", ...]]
      #   rhs = [:method_add_block, [:method_add_arg, [:call, Struct, ., :new], ...], block]
      #         where the receiver constant resolves to "Struct"
      # `CONST = Struct.new(...)` carries the same generated members whether or
      # not a `do … end` body follows it (schema_definitions.rb:113-121 has five
      # blockless ones), so both forms enter the struct-class path.
      # `ViteRuby::Build = Struct.new(...)` (vite_ruby/build.rb:7) names the
      # struct by a scoped path, a :const_path_field LHS.
      struct_call = struct_new_call(rhs)
      struct_lhs = if lhs.is_a?(Array) && lhs[0] == :var_field &&
                      lhs[1].is_a?(Array) && lhs[1][0] == :@const
                     lhs[1][1]
                   elsif lhs.is_a?(Array) && lhs[0] == :const_path_field
                     const_name(lhs)
                   end
      if struct_lhs && struct_call
        const_name_str = struct_lhs
        block = rhs[0] == :method_add_block ? rhs[2] : nil
        body = block.is_a?(Array) && (block[0] == :do_block || block[0] == :brace_block) ? block[2] : nil
        @namespace_stack.push(const_name_str)
        @visibility_stack.push(:public)
        fqn = current_fqn
        @classes[fqn] ||= new_class_info(const_name_str, fqn)
        @classes[fqn][:superclass] = "Struct"
        synthesize_struct_members(fqn, struct_call)
        walk_body(body) if body
        @visibility_stack.pop
        @namespace_stack.pop
      elsif lhs.is_a?(Array) && lhs[0] == :var_field &&
            lhs[1].is_a?(Array) && lhs[1][0] == :@const &&
            (call = class_new_call(rhs))
        superclass = class_new_superclass(call)
        body = class_new_body(rhs)
        @namespace_stack.push(lhs[1][1])
        @visibility_stack.push(:public)
        fqn = current_fqn
        @classes[fqn] ||= new_class_info(lhs[1][1], fqn)
        @classes[fqn][:superclass] = superclass if superclass
        walk_body(body) if body
        @visibility_stack.pop
        @namespace_stack.pop
      else
        node.each { |child| walk(child) if child.is_a?(Array) }
      end
    when :program
      # A top-level `if defined?(X) ... return end` ends the file for the Ruby
      # that has X, so the fallback after it is dead on the Ruby the port
      # mirrors (railties' test_unit/test_parser.rb:10-49 keeps a Ripper
      # TestParser below a Prism one).
      node[1].each do |stmt|
        next unless stmt.is_a?(Array)
        walk(stmt)
        break if stmt[0] == :if && stmt[1].is_a?(Array) && stmt[1][0] == :defined &&
                 stmt[2].is_a?(Array) && stmt[2].last == [:return0]
      end
    when ->(type) { type == :if && jruby_engine_test?(node[1]) }
      walk(node[3])
    when :bodystmt, :body_stmt, :stmts_add, :stmts_new,
         :begin, :else, :elsif, :if, :if_mod, :unless, :unless_mod,
         :rescue, :ensure, :while, :until, :case, :when
      node.each { |child| walk(child) if child.is_a?(Array) }
    else
      node.each { |child| walk(child) if child.is_a?(Array) }
    end
  end

  # `RUBY_ENGINE == 'jruby'`, false on the MRI the port mirrors, so only the
  # `else` arm's definitions exist (rack-session's encryptor.rb:331-344).
  def jruby_engine_test?(node)
    node.is_a?(Array) && node[0] == :binary && node[2] == :== &&
      node[1].is_a?(Array) && node[1][0] == :var_ref && node[1][1][1] == "RUBY_ENGINE" &&
      describe_arg(node[3], []) == "str:jruby"
  end

  def process_module(node)
    name = const_name(node[1])
    return unless name

    @namespace_stack.push(name)
    @visibility_stack.push(:public)
    @module_function_stack.push(false)
    @local_constants_stack.push({})

    fqn = current_fqn
    @modules[fqn] ||= new_class_info(name, fqn)

    @attr_names_stack.push(collect_attr_declarations(node[2]))
    walk_body(node[2])
    @attr_names_stack.pop

    @local_constants_stack.pop
    @module_function_stack.pop
    @visibility_stack.pop
    @namespace_stack.pop
  end

  def process_class(node)
    name = const_name(node[1])
    return unless name

    delegated = delegate_class_target(node[2])
    super_node = node[2].is_a?(Array) && node[2][0] == :aref ? node[2][1] : node[2]
    if super_node.is_a?(Array) && super_node[0] == :paren && super_node[1].is_a?(Array) &&
       super_node[1].length == 1 && super_node[1][0].is_a?(Array) && super_node[1][0][0] == :ifop &&
       const_name(super_node[1][0][2]) == "Object"
      super_node = super_node[1][0][3]
    end
    constantized = super_node.is_a?(Array) && super_node[0] == :call &&
                   super_node[3].is_a?(Array) && super_node[3][1] == "constantize"
    superclass = qualified_const_name(delegated || super_node) if node[2] && !constantized
    if super_node.is_a?(Array) && super_node[0] == :var_ref && super_node[1][0] == :@ident
      local = @local_constants_stack.last[super_node[1][1]]
      superclass = local[:const] if local
    end

    @namespace_stack.push(name)
    @visibility_stack.push(:public)
    @module_function_stack.push(false)
    @local_constants_stack.push({})

    fqn = current_fqn
    @classes[fqn] ||= new_class_info(name, fqn)
    # A second definition with another superclass is one Ruby never loads beside the
    # first (devise-security's per-ORM `NotPersistedError`), so the first is kept.
    if superclass && !@classes[fqn][:superclass]
      @classes[fqn][:superclass] = superclass
      @classes[fqn][:superclassGuard] = local.slice(:defined, :scope, :else) if local&.key?(:defined)
    end
    @classes[fqn][:delegateClass] = true if delegated && superclass
    @classes[fqn][:constantizedSuperclass] = true if constantized
    synthesize_struct_members(fqn, node[2]) if superclass == "Struct"

    body = node[3] || node[2]
    @attr_names_stack.push(collect_attr_declarations(body))
    walk_body(body)
    @attr_names_stack.pop

    @local_constants_stack.pop
    @module_function_stack.pop
    @visibility_stack.pop
    @namespace_stack.pop
  end

  def record_local_constant(node)
    name = assign_target_local(node[1])
    return unless name
    locals = @local_constants_stack.last
    value = node[0] == :assign ? local_constant_value(node[2]) : nil
    locals[name] = locals.key?(name) && locals[name] != value ? nil : value
  end

  def walk_block(node)
    locals = @local_constants_stack.last
    params = (node[1] || []).flatten.each_cons(2).filter_map { |type, name| name if type == :@ident }
    shadowed = locals.slice(*params)
    shadowed.each_key { |name| locals[name] = nil }
    node.each { |child| walk(child) if child.is_a?(Array) }
    locals.merge!(shadowed)
  end

  def local_constant_value(node)
    return { const: qualified_const_name(node) } if constant_ref?(node)
    return nil unless node.is_a?(Array) && node[0] == :if &&
                      node[1].is_a?(Array) && node[1][0] == :defined && constant_ref?(node[1][1])
    const = single_constant(node[2])
    return nil unless const
    fallback = node[3].is_a?(Array) && node[3][0] == :else ? single_constant(node[3][1]) : nil
    { const: const, defined: qualified_const_name(node[1][1]), scope: current_fqn, else: fallback }
  end

  def single_constant(stmts)
    qualified_const_name(stmts[0]) if stmts.length == 1 && constant_ref?(stmts[0])
  end

  def constant_ref?(node)
    return false unless node.is_a?(Array)
    case node[0]
    when :var_ref then node[1][0] == :@const
    when :top_const_ref then true
    when :const_path_ref then constant_ref?(node[1])
    else false
    end
  end

  # The `Struct.new(...)` call node of a `CONST = Struct.new(…)` RHS, bare or
  # block-suffixed; nil otherwise. A dynamic member list is not matched —
  # struct_member_names resolves only inline symbols and a `*CONST` splat.
  #
  # Both call shapes count: `:method_add_arg` is the parenthesised
  # `Struct.new(:a, :b)`, `:command_call` the paren-less
  # `Struct.new :a, :b` (actionpack/lib/action_dispatch/http/response.rb:434).
  def struct_new_call(rhs)
    return nil unless rhs.is_a?(Array)
    call = rhs[0] == :method_add_block ? rhs[1] : rhs
    return nil unless call.is_a?(Array) &&
                      (call[0] == :method_add_arg || call[0] == :command_call)
    const_name(call[1]) == "Struct" ? call : nil
  end

  # `Puma::Plugin.create do … end` registers `Class.new(self, &block)` under the
  # file's basename (puma/plugin.rb), so the block is the body of a class the
  # port names after that file: `inertia_ssr.rb` is `InertiaSsrPlugin`.
  def puma_plugin_create?(call)
    call.is_a?(Array) && call[0] == :call && const_name(call[1]) == "Puma::Plugin" &&
      ident_name(call[3]) == "create"
  end

  def process_puma_plugin(node)
    name = "#{File.basename(@current_file, ".rb").split("_").map(&:capitalize).join}Plugin"
    @namespace_stack.push(name)
    @visibility_stack.push(:public)
    fqn = current_fqn
    @classes[fqn] ||= new_class_info(name, fqn)
    @classes[fqn][:superclass] = "Puma::Plugin"
    walk_body(node[2][2])
    @visibility_stack.pop
    @namespace_stack.pop
  end

  def class_new_call(rhs)
    rhs = rhs[1] if rhs.is_a?(Array) && rhs[0] == :call && rhs[3].is_a?(Array) && rhs[3][1] == "new" &&
                    rhs[1].is_a?(Array) && rhs[1][0] == :method_add_block
    rhs = rhs[1] if rhs.is_a?(Array) && rhs[0] == :method_add_block
    call = rhs.is_a?(Array) && rhs[0] == :method_add_arg ? rhs : nil
    head = call ? call[1] : rhs
    return nil unless head.is_a?(Array) && head[0] == :call &&
                      const_name(head[1]) == "Class" && head[3].is_a?(Array) && head[3][1] == "new"
    call || head
  end

  def class_new_superclass(call)
    return nil unless call[0] == :method_add_arg
    paren = call[2]
    args = paren.is_a?(Array) && paren[0] == :arg_paren ? paren[1] : nil
    args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
    first = args.is_a?(Array) ? args[0] : nil
    first.is_a?(Array) ? qualified_const_name(first) : nil
  end

  def class_new_body(rhs)
    rhs = rhs[1] if rhs.is_a?(Array) && rhs[0] == :call && rhs[3].is_a?(Array) && rhs[3][1] == "new"
    return nil unless rhs.is_a?(Array) && rhs[0] == :method_add_block
    call = rhs[1][0] == :method_add_arg ? rhs[1][1] : rhs[1]
    return nil unless call.is_a?(Array) && call[0] == :call &&
                      const_name(call[1]) == "Class" && call[3][1] == "new"
    block = rhs[2]
    block.is_a?(Array) && (block[0] == :do_block || block[0] == :brace_block) ? block[2] : nil
  end

  # `class Attribute < Struct.new :relation, :name` (arel/attributes/attribute.rb:5)
  # generates a reader and a writer per member, plus an `initialize` taking the
  # members positionally (by keyword under `keyword_init: true`). None of them
  # appear in the source as `def`s.
  def synthesize_struct_members(fqn, struct_new_node)
    target = @classes[fqn]
    return unless target
    names = struct_member_names(struct_new_node)
    return if names.empty?

    names.each do |name|
      target[:instanceMethods] << {
        name: name,
        visibility: "public",
        params: [],
        file: @current_file,
        line: @current_line,
        reader: true,
        notes: "struct",
      }
      target[:instanceMethods] << {
        name: "#{name}=",
        visibility: "public",
        params: [{ name: "value", kind: "required" }],
        file: @current_file,
        line: @current_line,
        notes: "struct",
      }
    end
    # Both arms are optional: `Struct.new(:a, :b).new` and its keyword_init
    # twin both accept zero arguments, leaving the members nil.
    kind = keyword_init?(struct_new_node) ? "keyword" : "optional"
    target[:instanceMethods] << {
      name: "initialize",
      visibility: "public",
      params: names.map { |name| { name: name, kind: kind, default: "..." } },
      file: @current_file,
      line: @current_line,
      notes: "struct",
    }
  end

  # The member names of a `Struct.new(...)` call. Inline symbols
  # (`Struct.new :relation, :name`, arel/attributes/attribute.rb:5) are read
  # straight off the args; `Struct.new(*RFC4646_SUBTAGS)`
  # (i18n/locale/tag/rfc4646.rb:14) names them through a symbol-array constant
  # instead, resolved the same way the codegen loops resolve theirs.
  def struct_member_names(struct_new_node)
    names = extract_symbol_args(struct_new_node)
    return names unless names.empty?
    splatted_const_members(struct_new_node) || names
  end

  # The members of the first `*CONST` splat under `node`, or nil when there is
  # none or it does not resolve to a symbol array.
  def splatted_const_members(node)
    return nil unless node.is_a?(Array)
    if node[0] == :args_add_star
      members = resolve_const_symbol_array(const_name(node[2]))
      return members if members
    end
    node.each do |child|
      next unless child.is_a?(Array)
      found = splatted_const_members(child)
      return found if found
    end
    nil
  end

  # True for `Struct.new(:a, :b, keyword_init: true)`, whose generated
  # `initialize` takes the members as keywords rather than positionally.
  def keyword_init?(node)
    return false unless node.is_a?(Array)
    if node[0] == :assoc_new && node[1].is_a?(Array) && node[1][0] == :@label &&
       node[1][1] == "keyword_init:"
      value = node[2]
      return value.is_a?(Array) && value[0] == :var_ref &&
             value[1].is_a?(Array) && value[1][1] == "true"
    end
    node.any? { |child| child.is_a?(Array) && keyword_init?(child) }
  end

  def process_sclass(node)
    # class << self ... end — methods inside are class methods
    body = node[2]
    old_in_sclass = @in_sclass
    @in_sclass = true
    @visibility_stack.push(:public)
    @local_constants_stack.push({})
    walk_body(body)
    @local_constants_stack.pop
    @visibility_stack.pop
    @in_sclass = old_in_sclass
  end

  def process_def(node)
    # An umbrella scan harvests no methods (see scan_umbrella_file).
    return if @scanning_umbrella

    name_node = node[1]
    name = ident_name(name_node)
    return unless name

    params = extract_params(find_params(node), method(:string_opener_at))
    vis = current_visibility

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    method_info = {
      name: name,
      visibility: vis.to_s,
      params: params,
      file: @current_file,
      line: @current_line,
    }
    method_info[:docVisibility] = "public" if vis != :public && @current_doc_lines&.include?(@current_line)
    record_body_facts(method_info, node[3], find_params(node), fqn)
    collect_assigned_ivars(
      node[3],
      @in_sclass ? (target[:classIvars] ||= Set.new) : (target[:ivars] ||= Set.new),
      target[:classIvars] ||= Set.new,
    )
    if name == "initialize" && @modules[fqn] && !@in_sclass
      collect_assigned_ivars(node[3], assigned = Set.new)
      method_info[:assignedIvars] = assigned.sort unless assigned.empty?
    end
    record_included_hook_mixins(target, node[3], find_params(node)) if @in_sclass && name == "included"
    if INLINED_HOOKS.include?(name) || (@modules[fqn] && !@in_sclass)
      @def_end_lines ||= DefEndLines.new(@source).tap(&:parse).ends
      end_line = @def_end_lines[method_info[:line]]
      method_info[:endLine] = end_line if end_line
      method_info[:vendorFile] = @vendor_file if @vendor_file
    end
    if name == "method_missing" && !@in_sclass
      reader = method_missing_send_receiver(node[3], find_params(node))
      (target[:methodMissingSends] ||= []) << reader if reader
    end

    if @in_sclass
      target[:classMethods] << method_info
    elsif @module_function_stack.last && @modules[fqn]
      # Inside a module under `module_function`: record as a module method
      # (Mod.foo). The "private instance method on includer" half of Ruby
      # module_function semantics is intentionally not modelled — see
      # @module_function_stack init comment.
      target[:classMethods] << method_info
    else
      target[:instanceMethods] << method_info
    end

    maybe_update_module_file(fqn, target)
  end

  def process_defs(node)
    # def self.method_name or def obj.method_name
    return if @scanning_umbrella

    receiver = node[1]
    _dot = node[2]
    name_node = node[3]
    name = ident_name(name_node)
    return unless name
    # `def Null.complete!` (execution_wrapper.rb:11) is a singleton method on a
    # constant's object, not a class method of the enclosing class; builder's
    # `def XChar.unicode` inside `module XChar` names the enclosing module.
    if receiver.is_a?(Array) && receiver[0] == :var_ref && receiver[1].is_a?(Array) && receiver[1][0] == :@const
      return unless receiver[1][1] == current_fqn.to_s.split("::").last
    end

    params = extract_params(find_params_defs(node), method(:string_opener_at))

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    method_info = {
      name: name,
      visibility: "public",
      params: params,
      file: @current_file,
      line: @current_line,
    }
    collect_assigned_ivars(node[5], target[:classIvars] ||= Set.new)
    old_in_defs = @in_defs
    begin
      @in_defs = true
      record_body_facts(method_info, node[5], find_params_defs(node), fqn)
    ensure
      @in_defs = old_in_defs
    end

    target[:classMethods] << method_info

    maybe_update_module_file(fqn, target)
    record_define_method_macro(fqn, name, find_params_defs(node), node[5])

    each_base_class_attribute(node[5]) { |call| process_method_add_arg(call) } if %w[extended included].include?(name)
    record_included_hook_mixins(target, node[5], find_params_defs(node)) if name == "included"
  end

  def record_boot_mixin(receiver, name, args)
    return false unless @in_on_load.positive? && %w[include prepend].include?(name)
    return false unless receiver.is_a?(Array) && %i[var_ref const_path_ref top_const_ref].include?(receiver[0])
    target = const_name(receiver)
    return false unless target && target.match?(/\A[A-Z]/)
    names = extract_const_args(args, keep_absolute: true)
    return true if names.empty?
    (@boot_mixins ||= []) << { target: target, context: current_fqn, statement: { kind: name, names: names } }
    true
  end

  public def drop_files!(filepaths, package_root)
    files = filepaths.map { |f| f.delete_prefix("#{package_root.chomp("/")}/") }
    [@classes, @modules].each { |table| table.reject! { |_fqn, info| files.include?(info[:file]) } }
    [@file_constants, @file_hash_keys].each { |table| files.each { |f| table.delete(f) } }
  end

  public def resolve_boot_mixins!
    (@boot_mixins || []).each do |mixin|
      scopes = mixin[:context].to_s.split("::")
      candidates = scopes.length.downto(0).map { |n| (scopes.first(n) + [mixin[:target]]).join("::") }
      fqn = candidates.find { |c| @classes[c] || @modules[c] }
      next unless fqn
      ((@classes[fqn] || @modules[fqn])[:bootMixins] ||= []) << mixin[:statement]
    end
  end

  def record_included_hook_mixins(target, body, params)
    base = params.is_a?(Array) && params[1].is_a?(Array) && params[1][0].is_a?(Array) ? ident_name(params[1][0]) : nil
    return unless base
    on_base = ->(n) { n.is_a?(Array) && %i[var_ref vcall].include?(n[0]) && ident_name(n[1]) == base }
    scan = lambda do |n|
      return unless n.is_a?(Array)
      statement =
        if n[0] == :command_call && on_base.(n[1])
          name = ident_name(n[3])
          args = n[4].is_a?(Array) && n[4][0] == :args_add_block ? n[4][1] : nil
          if name == "send" && args.is_a?(Array) && args[0].is_a?(Array) && args[0][0] == :symbol_literal
            kind = ident_name(args[0][1][1])
            { kind: kind, names: extract_const_args(args[1..], keep_absolute: true) } if %w[include prepend].include?(kind)
          elsif %w[include prepend].include?(name)
            { kind: name, names: extract_const_args(n[4], keep_absolute: true) }
          end
        elsif n[0] == :method_add_arg && n[1].is_a?(Array) && n[1][0] == :call && on_base.(n[1][1]) &&
              %w[include prepend].include?(ident_name(n[1][3]))
          { kind: ident_name(n[1][3]), names: extract_const_args_from_paren(n[2], keep_absolute: true) }
        end
      if statement
        (target[:includedHookMixins] ||= []) << statement if statement[:names].any?
      else
        n.each { |c| scan.(c) }
      end
    end
    scan.(body)
  end

  def each_base_class_attribute(node, &block)
    return unless node.is_a?(Array)

    if node[0] == :method_add_arg && node[1].is_a?(Array) && node[1][0] == :call
      yield node
    else
      node.each { |child| each_base_class_attribute(child, &block) }
    end
  end

  # Update a module's or class's file to where its first method is defined, not
  # where it was first opened. Rails reopens an entity in a file that carries no
  # methods of its own whenever it hangs nested autoloads off it —
  # `encryption.rb:39`'s `class Cipher; eager_autoload { autoload :Aes256Gcm }`
  # reopens `Cipher`, and "encryption.rb" sorts before "encryption/cipher.rb",
  # so without this the whole class is attributed to the umbrella file and every
  # faithfully-placed TS member scores as a `moved` extra.
  def maybe_update_module_file(fqn, target)
    return unless @modules[fqn] || @classes[fqn]
    return if target[:named_file]
    if File.basename(@current_file.to_s, ".rb") == fqn.to_s.split("::").last.gsub(/([a-z\d])([A-Z])/, '\1_\2').downcase
      target[:named_file] = true
      target[:first_method_file] = @current_file
      target[:file] = @current_file
      return
    end
    return if target[:first_method_file]
    target[:first_method_file] = @current_file
    target[:file] = @current_file
  end

  def process_command(node)
    cmd_name = if node[0] == :command
      ident_name(node[1])
    elsif node[0] == :command_call
      ident_name(node[3])
    end
    return unless cmd_name

    args = node[0] == :command ? node[2] : node[4]

    # `singleton_class.attr_accessor :foo` declares singleton (class) accessors
    # on the enclosing module/class, the same as `class << self; attr_accessor`.
    # Top-level Rails module config (writing_role, reading_role, …) uses this
    # form; without forcing the class bucket they leak as instance methods.
    on_singleton = node[0] == :command_call && singleton_class_receiver?(node[1])

    # Umbrella scans harvest no methods; ignore every command in the umbrella file.
    return if @scanning_umbrella

    return if node[0] == :command_call && record_boot_mixin(node[1], cmd_name, args)
    if node[0] == :command_call && node[1].is_a?(Array) && [:var_ref, :const_path_ref].include?(node[1][0]) &&
       (recv_fqn = const_name(node[1])) && process_forwarded_class_eval_macro(recv_fqn, cmd_name, args)
      return
    end

    if cmd_name == "autoload" && node[0] == :command && (target = @modules[current_fqn]) && !target[:first_method_file]
      target[:file] = @current_file
    end

    return if node[0] == :command && walk_literal_string_eval(cmd_name, args)

    # Zeitwerk's `internal def foo` (zeitwerk/internal.rb:6-11) is `private`
    # plus a public `__foo` alias.
    if cmd_name == "internal" && args.is_a?(Array) && args.flatten.include?(:def)
      prev_vis = @visibility_stack[-1]
      @visibility_stack[-1] = :private
      walk(args)
      @visibility_stack[-1] = prev_vis
      return
    end

    if cmd_name == "internal"
      apply_visibility_to_named(extract_symbol_args(args), :private)
      return
    end

    case cmd_name
    when "private", "protected", "public"
      # No-args form (`private`) flips the default visibility for the scope.
      # Symbol-args form (`private :foo, :bar`) retroactively marks those
      # named methods — without this, methods defined above as public would
      # stay tagged public, causing them to be misclassified.
      if args.nil? || (args.is_a?(Array) && args[0] == :args_new)
        @visibility_stack[-1] = cmd_name.to_sym
      elsif args.is_a?(Array) && args.flatten.intersect?([:def, "attr_reader", "attr_writer", "attr_accessor"])
        prev_vis = @visibility_stack[-1]
        @visibility_stack[-1] = cmd_name.to_sym
        walk(args)
        @visibility_stack[-1] = prev_vis
      else
        names = extract_symbol_args(args)
        apply_visibility_to_named(names, cmd_name.to_sym) unless names.empty?
      end
    when "private_class_method"
      process_private_class_method(args)
    when "private_constant"
      target = @classes[current_fqn] || @modules[current_fqn]
      (target[:privateConstants] ||= []).concat(extract_symbol_args(args)) if target
    when "include"
      @in_sclass ? process_extend(args) : process_include(args)
    when "prepend"
      process_prepend(extract_const_args(args, keep_absolute: true))
    when "extend"
      process_extend(args)
    when "attr_reader", "attr"
      process_attr(args, :reader, force_class: on_singleton)
    when "attr_writer"
      process_attr(args, :writer, force_class: on_singleton)
      record_attr_ivars(args, "", on_singleton)
    when "attr_accessor"
      process_attr(args, :accessor, force_class: on_singleton)
      record_attr_ivars(args, "", on_singleton)
    when "attr_internal_reader"
      process_attr(args, :reader, force_class: on_singleton)
    when "attr_internal_writer"
      process_attr(args, :writer, force_class: on_singleton)
      record_attr_ivars(args, "_", on_singleton)
    when "attr_internal", "attr_internal_accessor"
      process_attr(args, :accessor, force_class: on_singleton)
      record_attr_ivars(args, "_", on_singleton)
    when "alias_method"
      process_alias_method(args)
    when "define_method"
      # Block-less bare-command form, `define_method :foo, &blk`. The block
      # forms (`define_method :foo do … end`, `define_method(:foo) { … }`) do
      # NOT arrive here: they are method_add_block nodes consumed by
      # process_define_method_block, which needs the block to read the params
      # off. This arm and the method_add_arg one below it exist so the two
      # block-less shapes are handled as symmetrically as alias_method's.
      process_define_method(args, nil)
    when "class_attribute"
      process_mattr(args, reader: true, writer: true, predicate: true, class_attr: true)
    when "cattr_accessor", "mattr_accessor", "thread_cattr_accessor", "thread_mattr_accessor", "config_accessor"
      process_mattr(args, reader: true, writer: true, predicate: false, class_attr: false)
    when "cattr_reader", "mattr_reader", "thread_cattr_reader", "thread_mattr_reader"
      process_mattr(args, reader: true, writer: false, predicate: false, class_attr: false)
    when "cattr_writer", "mattr_writer", "thread_cattr_writer", "thread_mattr_writer"
      process_mattr(args, reader: false, writer: true, predicate: false, class_attr: false)
    when "scope"
      process_scope(args)
    when "define_model_callbacks"
      process_define_model_callbacks(args)
    when "delegate"
      process_delegate(args, force_class: on_singleton)
    when "delegate_missing_to"
      process_delegate_missing_to
    when "def_delegators"
      process_def_delegators(args)
    when "def_delegator"
      process_def_delegators(args, aliasing: true)
    when "define_column_methods"
      process_define_column_methods(args)
    when "module_function"
      process_module_function(args)
    else
      process_define_method_macro(cmd_name, args) unless process_class_eval_macro(cmd_name, args)
    end
  end

  # `def self.hash_accessor(*names); names.each { |n| class_eval "def #{n}…" }; end`
  # (warden config.rb:21-33): a later `hash_accessor :a, :b` generates the
  # template's defs per symbol, as process_each_codegen does for a literal loop.
  def record_class_eval_macro(fqn, name, params, body)
    rest = params.is_a?(Array) && params[0] == :params ? params[3] : nil
    rest_name = rest.is_a?(Array) && rest[0] == :rest_param ? ident_name(rest[1]) : nil
    return record_class_eval_member_macro(fqn, name, params, body) unless rest_name
    visit = lambda do |n|
      return unless n.is_a?(Array)
      if n[0] == :method_add_block && n[1].is_a?(Array) && n[1][0] == :call &&
         ident_name(n[1][3]) == "each" && n[1][1].is_a?(Array) && n[1][1][0] == :var_ref &&
         ident_name(n[1][1][1]) == rest_name
        loop_var = block_param_name(n[2])
        template = loop_var && codegen_template(n[2][2], loop_var)
        ((@class_eval_macros ||= {})[fqn] ||= {})[name] = template if template
        return
      end
      n.each { |c| visit.call(c) }
    end
    visit.call(body)
  end

  def record_class_eval_member_macro(fqn, name, params, body)
    required = params.is_a?(Array) && params[0] == :params ? params[1] : nil
    first = required.is_a?(Array) && required[0] ? ident_name(required[0]) : nil
    return unless first
    template = codegen_template(body, first)
    if template
      ((@class_eval_macros ||= {})[fqn] ||= {})[name] = template
      ((@class_eval_macro_sites ||= {})[fqn] ||= {})[name] = [@current_file, @current_line]
      return
    end
    visit = lambda do |n|
      return unless n.is_a?(Array)
      if n[0] == :command_call && n[1].is_a?(Array) && [:var_ref, :const_path_ref].include?(n[1][0])
        list = positional_arg_list(n[4])
        arg = list.is_a?(Array) ? list[0] : nil
        if arg.is_a?(Array) && arg[0] == :var_ref && ident_name(arg[1]) == first &&
           (const = const_name(n[1]))
          ((@class_eval_forwards ||= {})[fqn] ||= {})[name] = [const, ident_name(n[3])]
          return
        end
      end
      n.each { |c| visit.call(c) }
    end
    visit.call(body)
  end

  def process_forwarded_class_eval_macro(recv_fqn, cmd_name, args)
    target_fqn, macro = @class_eval_forwards&.dig(recv_fqn, cmd_name)
    unless target_fqn
      (@pending_forwarded_macros ||= []) << [recv_fqn, cmd_name, args, @current_file, @current_line]
      return false
    end
    template = @class_eval_macros&.dig(target_fqn, macro)
    target = @classes[target_fqn] || @modules[target_fqn]
    return false unless template && target
    saved = [@current_file, @current_line]
    @current_file, @current_line = @class_eval_macro_sites.dig(target_fqn, macro)
    leading_symbol_args(args).each do |member|
      codegen_template_defs(template, member).each do |def_name, generated|
        record_metaprogrammed_method(target_fqn, target, def_name,
                                     extract_params(generated[:params], method(:string_opener_at)),
                                     "class_eval_macro", body: generated[:body],
                                     params_node: generated[:params])
      end
    end
    true
  ensure
    @current_file, @current_line = saved if saved
  end

  def finish_forwarded_class_eval_macros
    pending, @pending_forwarded_macros = @pending_forwarded_macros, nil
    (pending || []).each do |recv_fqn, cmd_name, args, file, line|
      next unless @class_eval_forwards&.dig(recv_fqn, cmd_name)
      @current_file, @current_line = file, line
      process_forwarded_class_eval_macro(recv_fqn, cmd_name, args)
    end
  end

  def process_with_options_forwards(node)
    call = node[1]
    return unless call.is_a?(Array) && call[0] == :command_call && ident_name(call[3]) == "with_options"
    recv_fqn = call[1].is_a?(Array) && [:var_ref, :const_path_ref].include?(call[1][0]) ? const_name(call[1]) : nil
    return unless recv_fqn
    visit = lambda do |n, local|
      return unless n.is_a?(Array)
      if n[0] == :method_add_block && n[2].is_a?(Array) && (param = block_param_name(n[2]))
        inner = n[1]
        if inner.is_a?(Array) && inner[0] == :command_call && ident_name(inner[3]) == "with_options"
          visit.call(n[2], param)
          return
        end
      end
      if n[0] == :command_call && n[1].is_a?(Array) && n[1][0] == :var_ref &&
         ident_name(n[1][1]) == local
        process_forwarded_class_eval_macro(recv_fqn, ident_name(n[3]), n[4])
      end
      n.each { |c| visit.call(c, local) }
    end
    param = block_param_name(node[2])
    visit.call(node[2], param) if param
  end

  def process_class_eval_macro(cmd_name, args)
    fqn = current_fqn
    template = @class_eval_macros&.dig(fqn, cmd_name)
    target = @classes[fqn] || @modules[fqn]
    return false unless template && target
    leading_symbol_args(args).each do |member|
      codegen_template_defs(template, member).each do |def_name, generated|
        record_metaprogrammed_method(fqn, target, def_name,
                                     extract_params(generated[:params], method(:string_opener_at)),
                                     "class_eval_macro", body: generated[:body],
                                     params_node: generated[:params])
      end
    end
    maybe_update_module_file(fqn, target)
    true
  end

  def record_define_method_macro(fqn, name, params_node, body)
    params = params_node.is_a?(Array) && params_node[0] == :paren ? params_node[1] : params_node
    record_class_eval_macro(fqn, name, params, body)
    first = params.is_a?(Array) && params[0] == :params && params[1].is_a?(Array) ? params[1][0] : nil
    param = first && ident_name(first)
    return unless param
    each_metaprogramming_call(body) do |kind, args, block_params, block_body|
      next unless kind == "define_method"
      list = positional_arg_list(args)
      next unless list.is_a?(Array) && list[0].is_a?(Array) && list[0][0] == :var_ref &&
                  ident_name(list[0][1]) == param
      ((@define_method_macros ||= {})[fqn] ||= {})[name] = [block_params, block_body]
    end
  end

  def process_define_method_macro(cmd_name, args)
    fqn = current_fqn
    macro = @define_method_macros&.dig(fqn, cmd_name)
    return unless macro
    target = @classes[fqn] || @modules[fqn]
    name = leading_symbol_args(args).first
    return unless target && name
    params_node, body = macro
    record_metaprogrammed_method(fqn, target, name, extract_params(params_node, method(:string_opener_at)),
                                 "define_method_macro", body: body, params_node: params_node)
    maybe_update_module_file(fqn, target)
  end

  def process_fcall(node)
    cmd_name = ident_name(node[1])
    case cmd_name
    when "private", "protected", "public"
      @visibility_stack[-1] = cmd_name.to_sym
    when "module_function"
      @module_function_stack[-1] = true
    end
  end

  def process_vcall(node)
    cmd_name = ident_name(node[1])
    case cmd_name
    when "private", "protected", "public"
      @visibility_stack[-1] = cmd_name.to_sym
    when "module_function"
      @module_function_stack[-1] = true
    end
  end

  def process_method_add_arg(node)
    record_load_hook_target(node)
    if node[1].is_a?(Array) && node[1][0] == :call &&
       record_boot_mixin(node[1][1], ident_name(node[1][3]), node[2])
      return
    end
    return if node[1].is_a?(Array) && node[1][0] == :call && process_const_include(node[1], node[2])

    # `base.class_attribute(:foo, …)` inside `def self.extended(base)` /
    # `def self.included(base)` (activerecord/lib/active_record/enum.rb:166-168)
    # declares the attribute on whatever extends the module, as the bare
    # `class_attribute` of an `included do` block does.
    if node[1].is_a?(Array) && node[1][0] == :call && ident_name(node[1][3]) == "class_attribute" &&
       node[1][1].is_a?(Array) && %i[var_ref vcall].include?(node[1][1][0]) &&
       ident_name(node[1][1][1]) == "base"
      process_mattr(node[2], reader: true, writer: true, predicate: true, class_attr: true)
      return
    end

    if node[1].is_a?(Array) && node[1][0] == :call && ident_name(node[1][3]) == "send" &&
       singleton_class_receiver?(node[1][1]) && extract_symbol_args_from_paren(node[2])[0] == "alias_method"
      process_alias_method(node[2], sent_to_singleton: true)
      return
    end

    # Handle things like: private(def ...) or public(:method_name)
    if node[1].is_a?(Array) && node[1][0] == :fcall
      cmd_name = ident_name(node[1][1])
      case cmd_name
      when "private", "protected", "public"
        # Either inline `private def foo; end` (recurse so the def is
        # visited under the adjusted visibility) or the paren symbol form
        # `private(:foo, :bar)` which retroactively marks named methods.
        args = node[2]
        names = args.is_a?(Array) ? extract_symbol_args_from_paren(args) : []
        if names.empty?
          prev_vis = @visibility_stack[-1]
          @visibility_stack[-1] = cmd_name.to_sym
          walk(args) if args.is_a?(Array)
          @visibility_stack[-1] = prev_vis
        else
          apply_visibility_to_named(names, cmd_name.to_sym)
        end
      when "private_class_method"
        process_private_class_method(node[2])
      when "attr_reader", "attr_writer", "attr_accessor", "attr_internal", "attr_internal_reader",
           "attr_internal_writer", "attr_internal_accessor"
        process_attr_from_arg_paren(node[2], cmd_name)
      when "include"
        @in_sclass ? process_extend_from_arg_paren(node[2]) : process_include_from_arg_paren(node[2])
      when "prepend"
        process_prepend(extract_const_args_from_paren(node[2], keep_absolute: true))
      when "extend"
        process_extend_from_arg_paren(node[2])
      when "scope"
        process_scope_from_arg_paren(node[2])
      when "define_model_callbacks"
        process_define_model_callbacks(node[2])
      when "class_attribute"
        process_mattr(node[2], reader: true, writer: true, predicate: true, class_attr: true)
      when "cattr_accessor", "mattr_accessor", "thread_cattr_accessor", "thread_mattr_accessor", "config_accessor"
        process_mattr(node[2], reader: true, writer: true, predicate: false, class_attr: false)
      when "cattr_reader", "mattr_reader", "thread_cattr_reader", "thread_mattr_reader"
        process_mattr(node[2], reader: true, writer: false, predicate: false, class_attr: false)
      when "cattr_writer", "mattr_writer", "thread_cattr_writer", "thread_mattr_writer"
        process_mattr(node[2], reader: false, writer: true, predicate: false, class_attr: false)
      when "delegate"
        process_delegate(node[2])
      when "delegate_missing_to"
        process_delegate_missing_to
      when "def_delegators"
        process_def_delegators(node[2])
      when "def_delegator"
        process_def_delegators(node[2], aliasing: true)
      when "module_function"
        process_module_function(node[2])
      when "register_detail"
        process_register_detail(node[2])
      when "define_method"
        # Block-less parenthesized form, `define_method(:foo, some_proc)` —
        # the counterpart of process_command's bare-command arm. The far
        # commoner `define_method(:foo) { … }` is a method_add_block instead,
        # and the descent guard in walk keeps it from reaching here twice.
        process_define_method(node[2], nil)
      end
    else
      walk(node[1]) if node[1].is_a?(Array)
      walk(node[2]) if node[2].is_a?(Array)
    end
  end

  # Handle `module_function` with arguments: `module_function :foo, :bar`
  # retroactively moves named instance methods to classMethods. Bare
  # `module_function` (no args) is handled in process_fcall/process_vcall
  # via @module_function_stack.
  def process_module_function(args)
    if args.nil? || (args.is_a?(Array) && args[0] == :args_new)
      @module_function_stack[-1] = true
      return
    end
    # `module_function def server` (actioncable/lib/action_cable.rb:77): the
    # def is the argument, so it is walked first and then moved by its name.
    defs = args.is_a?(Array) ? args.flatten(1).select { |n| n.is_a?(Array) && n[0] == :def } : []
    defs.each { |d| walk(d) }
    names = extract_symbol_args(args) + defs.map { |d| ident_name(d[1]) }.compact
    return if names.empty?
    fqn = current_fqn
    target = @modules[fqn]
    return unless target
    moved, kept = target[:instanceMethods].partition { |m| names.include?(m[:name]) }
    target[:instanceMethods] = kept
    target[:classMethods].concat(moved)
  end

  def apply_visibility_to_named(names, vis)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    bucket = @in_sclass ? :classMethods : :instanceMethods
    target[bucket].each do |m|
      next unless names.include?(m[:name])

      m[:visibility] = vis.to_s
      m.delete(:docVisibility)
      m.delete(:alias_inherits_visibility)
    end
  end

  def process_private_class_method(args)
    target = @classes[current_fqn] || @modules[current_fqn]
    return unless target && args.is_a?(Array)

    walk(args)
    names = extract_symbol_args(args) + singleton_def_names(args)
    target[:classMethods].each { |m| m[:visibility] = "private" if names.include?(m[:name]) }
  end

  def singleton_def_names(node)
    return [] unless node.is_a?(Array)
    return [ident_name(node[3])] if node[0] == :defs

    node.flat_map { |child| singleton_def_names(child) }
  end

  # `ActiveSupport.on_load(:active_job) { include ActiveRecord::Railties::JobRuntime }`
  # (railtie.rb:271-273) includes the module into ActiveJob::Base when that
  # framework loads — NOT into the lexically enclosing Railtie. Attributing it
  # to `current_fqn` credits the module's methods to a class Rails never puts
  # them on, so `include`/`extend` inside an on_load block records nothing.
  # A bare `included do … end` in a module body. ActiveSupport::Concern runs
  # that block with the INCLUDER as self (concern.rb:137-138), so the singleton
  # methods it defines — `def self.x`, `class_attribute`, `class << self;
  # attr_accessor`, `define_model_callbacks` (callbacks.rb:412-417) — are the
  # includer's class methods, not the module's. Walked in place and filed on the
  # module like any other, then marked `included: true` so consumers can carry
  # them into the host the way they already carry `M::ClassMethods`.
  def concern_included_block?(node)
    call = node[1]
    call = call[1] if call.is_a?(Array) && call[0] == :method_add_arg
    call.is_a?(Array) && %i[fcall vcall].include?(call[0]) &&
      call[1].is_a?(Array) && call[1][0] == :@ident && call[1][1] == "included"
  end

  def on_load_block?(node)
    return false unless node.is_a?(Array) && node[0] == :method_add_block
    call = node[1]
    found = false
    walker = lambda do |n|
      return if found || !n.is_a?(Array)
      found = true if n[0] == :@ident && n[1] == "on_load"
      n.each { |c| walker.call(c) if c.is_a?(Array) }
    end
    walker.call(call)
    found
  end

  def concern_class_methods_block?(node)
    call = node[1]
    call = call[1] if call.is_a?(Array) && call[0] == :method_add_arg
    call.is_a?(Array) && %i[fcall vcall].include?(call[0]) &&
      call[1].is_a?(Array) && call[1][0] == :@ident && call[1][1] == "class_methods"
  end

  def process_concern_class_methods(node)
    block = node[2]
    body = block.is_a?(Array) && %i[do_block brace_block].include?(block[0]) ? block[2] : nil
    return unless body

    @namespace_stack.push("ClassMethods")
    @visibility_stack.push(:public)
    @module_function_stack.push(false)
    fqn = current_fqn
    @modules[fqn] ||= new_class_info("ClassMethods", fqn)
    @attr_names_stack.push(collect_attr_declarations(body))
    walk_body(body)
    @attr_names_stack.pop
    @module_function_stack.pop
    @visibility_stack.pop
    @namespace_stack.pop
  end

  # `ActiveSupport.on_load(:action_controller) { include ControllerRuntime }`
  # (activerecord/railtie.rb:267-269) runs with self bound to each class that
  # calls `run_load_hooks(:action_controller, self)` (lazy_load_hooks.rb:91-93),
  # so the include is recorded per hook and resolved onto those classes.
  def on_load_hook_name(call)
    call = call[1] if call.is_a?(Array) && call[0] == :method_add_arg && (args = call[2])
    args ||= call.is_a?(Array) && call[0] == :command_call ? call[4] : nil
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
    first = args.is_a?(Array) ? args[0] : nil
    first.is_a?(Array) && first[0] == :symbol_literal ? ident_name(first[1]) : nil
  end

  def record_on_load_include(names)
    hook = (@on_load_hooks || []).last
    return unless hook && names.any?
    (@hook_mixins ||= []) << { hook: hook, statement: { kind: "include", names: names } }
  end

  def record_load_hook_target(node)
    call, args =
      case node[0]
      when :command_call then [node, node[4]]
      when :method_add_arg then [node[1], node[2].is_a?(Array) && node[2][0] == :arg_paren ? node[2][1] : nil]
      end
    return unless call.is_a?(Array) && %i[call command_call].include?(call[0]) && ident_name(call[3]) == "run_load_hooks"
    args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
    return unless args.is_a?(Array) && args.length == 2
    hook = args[0].is_a?(Array) && args[0][0] == :symbol_literal ? ident_name(args[0][1][1]) : nil
    return unless hook && args[1].is_a?(Array)
    fqn =
      if args[1][0] == :var_ref && args[1][1][1] == "self"
        current_fqn
      elsif %i[var_ref const_path_ref top_const_ref].include?(args[1][0]) && (name = qualified_const_name(args[1]))
        lookup_ancestor(name, current_fqn.to_s, @modules.merge(@classes))&.first
      end
    ((@load_hook_targets ||= {})[hook] ||= []) << fqn if @classes[fqn] || @modules[fqn]
  end

  def process_include(args)
    return record_on_load_include(extract_const_args(args, keep_absolute: true)) if @in_on_load.positive?
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    names = extract_const_args(args, keep_absolute: true)
    names.each { |mod_name| target[:includes] << mod_name }
    (@include_groups[[fqn, :includes]] ||= []) << names if names.any?
    record_include_order(target, names)
  end

  # `ReadOnlyError.include(HasCommand)` in the body that defines `ReadOnlyError`
  # (vendor/redis-client/v0.32.0/lib/redis_client.rb:223-229).
  def process_const_include(call, args)
    return false unless ident_name(call[3]) == "include" && @in_on_load.zero?
    return false unless call[1].is_a?(Array) && call[1][0] == :var_ref && call[1][1][0] == :@const
    fqn = [current_fqn, call[1][1][1]].compact.reject(&:empty?).join("::")
    target = @classes[fqn] || @modules[fqn]
    names = extract_const_args_from_paren(args, keep_absolute: true)
    return false unless target && names.any?

    target[:includes].concat(names)
    (@include_groups[[fqn, :includes]] ||= []) << names
    (target[:mixinOrder] ||= []) << { kind: "include", names: names }
    true
  end

  # An `include` inside a Concern's `included do` block runs on the including
  # class after the concern is appended, so it lands above the concern in the
  # host's ancestors, the way a `self.included` hook's `base.include` does.
  def record_include_order(target, names)
    return unless names.any?
    order = (target[:mixinOrder] ||= [])
    if @in_concern_included.positive?
      (target[:includedHookMixins] ||= []) << { kind: "include", names: names }
    else
      order << { kind: "include", names: names }
    end
  end

  def maybe_record_module_list(lhs, rhs)
    return unless lhs.is_a?(Array) && lhs[0] == :var_field
    const = lhs[1]
    return unless const.is_a?(Array) && const[0] == :@const
    rhs = unwrap_freeze(rhs)
    return unless rhs.is_a?(Array) && rhs[0] == :array && rhs[1].is_a?(Array)
    elements = rhs[1]
    return unless elements.all? { |e| e.is_a?(Array) && %i[var_ref const_path_ref top_const_ref].include?(e[0]) }
    names = elements.map { |e| qualified_const_name(e) }
    return if names.empty? || names.any?(&:nil?)
    (@module_lists ||= {})[[current_fqn, const[1]]] = names
  end

  def process_each_include(node)
    return if @in_on_load.positive?
    call = node[1]
    return unless call.is_a?(Array) && call[0] == :call && ident_name(call[3]) == "each"
    receiver = call[1]
    return unless receiver.is_a?(Array) && receiver[0] == :var_ref &&
                  receiver[1].is_a?(Array) && receiver[1][0] == :@const
    fqn = current_fqn
    names = (@module_lists ||= {})[[fqn, receiver[1][1]]]
    return unless names
    block = node[2]
    return unless block.is_a?(Array) && %i[do_block brace_block].include?(block[0])
    loop_var = block_param_name(block)
    return unless loop_var
    body = block[2]
    stmts = body.is_a?(Array) && body[0] == :bodystmt ? body[1] : body
    return unless stmts.is_a?(Array) && stmts.length == 1
    stmt = stmts[0]
    return unless stmt.is_a?(Array) && stmt[0] == :command && ident_name(stmt[1]) == "include"
    arg = stmt.dig(2, 1, 0)
    return unless arg.is_a?(Array) && arg[0] == :var_ref && ident_name(arg[1]) == loop_var
    target = @classes[fqn] || @modules[fqn]
    return unless target
    names.each do |mod_name|
      target[:includes] << mod_name
      (@include_groups[[fqn, :includes]] ||= []) << [mod_name]
      (target[:mixinOrder] ||= []) << { kind: "include", names: [mod_name] }
    end
  end

  def process_include_from_arg_paren(args)
    return record_on_load_include(extract_const_args_from_paren(args, keep_absolute: true)) if @in_on_load.positive?
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    names = extract_const_args_from_paren(args, keep_absolute: true)
    names.each { |mod_name| target[:includes] << mod_name }
    (@include_groups[[fqn, :includes]] ||= []) << names if names.any?
    record_include_order(target, names)
  end

  def process_prepend(names)
    return if @in_on_load.positive?
    target = @classes[current_fqn] || @modules[current_fqn]
    return unless target
    target[:prepends].concat(names)
    (target[:mixinOrder] ||= []) << { kind: "prepend", names: names } if names.any?
  end

  def process_extend(args)
    return if @in_on_load.positive?
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    names = extract_const_args(args, keep_absolute: true)
    names.each { |mod_name| target[:extends] << mod_name }
    (@include_groups[[fqn, :extends]] ||= []) << names if names.any?
    (target[:mixinOrder] ||= []) << { kind: "extend", names: names } if names.any?
  end

  def process_extend_from_arg_paren(args)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    names = extract_const_args_from_paren(args, keep_absolute: true)
    names.each { |mod_name| target[:extends] << mod_name }
    (@include_groups[[fqn, :extends]] ||= []) << names if names.any?
    (target[:mixinOrder] ||= []) << { kind: "extend", names: names } if names.any?
  end

  # Is `recv` a `singleton_class` receiver — either the bare
  # `singleton_class.attr_accessor` (vcall) or the explicit
  # `self.singleton_class.attr_accessor` (a `:call` whose method is
  # `singleton_class`)?
  def singleton_class_receiver?(recv)
    return false unless recv.is_a?(Array)
    case recv[0]
    when :vcall, :var_ref, :fcall
      ident_name(recv[1]) == "singleton_class"
    when :call
      # [:call, <receiver>, :".", method_ident]
      ident_name(recv[3]) == "singleton_class"
    else
      false
    end
  end

  def process_attr(args, kind, force_class: false)
    return if @scanning_umbrella

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    # `class << self; attr_accessor :foo; end` declares singleton accessors;
    # without bucketing into classMethods these would leak as instance methods
    # of every includer. `force_class` covers the `singleton_class.attr_accessor`
    # command form, with the same singleton effect.
    bucket = (@in_sclass || force_class) ? :classMethods : :instanceMethods

    vis = current_visibility
    names = extract_symbol_args(args) + star_const_symbols(args)
    names.each do |name|
      if kind == :reader || kind == :accessor
        entry = {
          name: name,
          visibility: vis.to_s,
          params: [],
          file: @current_file,
          line: @current_line,
          reader: true,
        }
        target[bucket] << entry
      end
      if kind == :writer || kind == :accessor
        entry = {
          name: "#{name}=",
          visibility: vis.to_s,
          params: [{ name: "value", kind: "required" }],
          file: @current_file,
          line: @current_line,
        }
        target[bucket] << entry
      end
      maybe_update_module_file(fqn, target)
    end
  end

  def process_attr_from_arg_paren(args, cmd_name)
    kind = case cmd_name
    when "attr_reader", "attr_internal_reader" then :reader
    when "attr_writer", "attr_internal_writer" then :writer
    when "attr_accessor", "attr_internal", "attr_internal_accessor" then :accessor
    end
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    vis = current_visibility
    names = extract_symbol_args_from_paren(args) + star_const_symbols(args)
    bucket = @in_sclass ? :classMethods : :instanceMethods
    names.each do |name|
      if kind == :reader || kind == :accessor
        target[bucket] << {
          name: name,
          visibility: vis.to_s,
          params: [],
          file: @current_file,
          line: @current_line,
          reader: true,
        }
      end
      if kind == :writer || kind == :accessor
        target[bucket] << {
          name: "#{name}=",
          visibility: vis.to_s,
          params: [{ name: "value", kind: "required" }],
          file: @current_file,
          line: @current_line,
        }
      end
      maybe_update_module_file(fqn, target)
    end
  end

  def process_alias_method(args, sent_to_singleton: false)
    # alias_method :new_name, :old_name — record as a method
    names = extract_symbol_args(args)
    names.shift if sent_to_singleton
    return if names.length < 1

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    new_name = names[0]
    vis = current_visibility
    entry = {
      name: new_name,
      visibility: vis.to_s,
      params: [],
      file: @current_file,
      line: @current_line,
      notes: "alias",
    }
    # Record the aliased target so resolve_aliases! can copy its real param
    # list — the alias has the target's arity, not zero. (See resolve_aliases!.)
    record_alias_target(entry, names[1], sent_to_singleton) if names[1]
    # Bucket on @in_sclass like process_alias: `alias_method` inside
    # `class << self` aliases a CLASS method (e.g. ActiveSupport::JSON's
    # singleton `alias_method :dump, :encode`), so both the alias and its
    # resolve target live in classMethods.
    bucket = @in_sclass || sent_to_singleton ? :classMethods : :instanceMethods
    target[bucket] << entry
    maybe_update_module_file(fqn, target)
  end

  # Bare `alias new old` keyword (distinct from the `alias_method` command,
  # which is handled above). Ripper emits `[:alias, new_node, old_node]`;
  # record the new name as a method, like a one-off `alias_method`.
  def process_alias(node)
    new_name = symbol_name(node[1])
    return unless new_name

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    bucket = @in_sclass ? :classMethods : :instanceMethods
    entry = {
      name: new_name,
      visibility: current_visibility.to_s,
      params: [],
      file: @current_file,
      line: @current_line,
      notes: "alias",
    }
    # Record the aliased target so resolve_aliases! can copy its real param
    # list — the alias has the target's arity, not zero. (See resolve_aliases!.)
    old_name = symbol_name(node[2])
    record_alias_target(entry, old_name) if old_name
    target[bucket] << entry
    maybe_update_module_file(fqn, target)
  end

  def record_alias_target(entry, name, sent_to_singleton = false)
    entry[:alias_target] = name
    target = @classes[current_fqn] || @modules[current_fqn]
    bucket = @in_sclass || sent_to_singleton ? :classMethods : :instanceMethods
    found = target[bucket].reverse_each.find { |m| m[:name] == name }
    return entry[:alias_inherits_visibility] = true if found.nil? || found[:alias_inherits_visibility]

    entry.merge!(found.slice(:visibility, :docVisibility))
  end

  DEFINE_METHOD_NOTES = %w[define_method define_method_macro].freeze

  # Resolve the two ways one bucket can end up holding the same name twice.
  #
  # A `Struct.new(...)` accessor lives on the anonymous struct SUPERCLASS, so
  # anything the class body defines under that name overrides it —
  # `Rfc4646 < Struct.new(*RFC4646_SUBTAGS)` (i18n rfc4646.rb:14) inherits a
  # plain `language` reader and then replaces four of the seven with
  # `define_method(name) { self[name].send(format) }` (rfc4646.rb:32-34). The
  # body's definition wins, and the struct accessor is dropped: keeping the
  # inherited no-body reader instead would tell the call gate those four
  # accessors make no calls, when Rails' make a format-dependent `send`.
  #
  # Then drop a `define_method` entry when a literal `def` of the same name
  # already occupies the bucket. Ruby source can define a method both ways in
  # mutually exclusive branches the extractor walks unconditionally — rack's
  # `utils.rb:183` picks `define_method(:escape_html, ERB…)` or `def
  # escape_html` off an `if defined?(ERB::Escape)` — and only one of the two is
  # ever live. The literal `def` wins: it carries the deps, calls and body
  # digest a metaprogrammed entry has no way to supply.
  public def dedupe_define_methods!
    (@classes.to_a + @modules.to_a).each do |_fqn, info|
      [:instanceMethods, :classMethods].each do |bucket|
        if info[bucket].any? { |m| m[:notes] == "struct" }
          defined_in_body = info[bucket].each_with_object(Set.new) do |m, acc|
            acc << m[:name] unless m[:notes] == "struct"
          end
          info[bucket].reject! { |m| m[:notes] == "struct" && defined_in_body.include?(m[:name]) }
        end
        next unless info[bucket].any? { |m| DEFINE_METHOD_NOTES.include?(m[:notes]) }
        literal = info[bucket].each_with_object(Set.new) do |m, acc|
          acc << m[:name] unless m[:notes]
        end
        info[bucket].reject! { |m| DEFINE_METHOD_NOTES.include?(m[:notes]) && literal.include?(m[:name]) }
      end
    end
  end

  # Aliases are recorded with empty params (the `alias`/`alias_method` form
  # names no parameters), but at runtime an alias shares its target method's
  # arity. A faithful TS port spells the delegator with the real parameters, so
  # the advisory arity check would false-flag the alias as a mismatch
  # (ruby min:0,max:0 vs ts min:N,max:N). Resolve each alias to its target's
  # param list — searching the same class/module bucket — so the comparison
  # sees the true arity. Runs after all package files are processed (targets may
  # be in a different file of a reopened class) and iterates to follow alias
  # chains (`alias a b; alias b c`). Cross-class/inherited targets that aren't in
  # the package stay empty (best-effort — the static walker can't see another
  # gem's source) and are left WITHOUT the `aliasResolved` flag, which is what
  # distinguishes them from an alias whose target legitimately takes zero
  # arguments. Drops the transient `alias_target` key afterward so it never
  # reaches the manifest.
  # Public: invoked by `run` per package and by the extractor unit test.
  public def resolve_aliases!
    all = @classes.merge(@modules)
    # Candidate table per (fqn, bucket): the bucket's own methods first, then —
    # second resolution stage — the methods reachable through the ancestors the
    # extractor recorded (`include`d modules and the superclass chain for
    # instance methods, `extend`ed modules for class methods). `||=` keeps a
    # same-bucket definition winning over any inherited one, mirroring Ruby's
    # method lookup. Built once and reused across passes.
    tables = {}
    all.each do |fqn, info|
      [:instanceMethods, :classMethods].each do |bucket|
        by_name = {}
        info[bucket].each { |m| by_name[m[:name]] ||= m }
        ancestor_methods(fqn, info, bucket, all).each { |m| by_name[m[:name]] ||= m }
        tables[[fqn, bucket]] = by_name
      end
    end

    # Fixpoint over ALL buckets at once, not per class: an alias may resolve to
    # an alias in an ancestor that is itself still unresolved, so a single
    # hash-ordered sweep would read an empty target and give up. Each
    # non-breaking pass resolves at least one previously-unresolved alias (and
    # resolved ones are skipped afterwards via `aliasResolved`), so the
    # unresolved count strictly decreases and the loop always terminates — no
    # arbitrary iteration cap.
    loop do
      changed = false
      all.each do |fqn, info|
        [:instanceMethods, :classMethods].each do |bucket|
          by_name = tables[[fqn, bucket]]
          info[bucket].each do |m|
            next unless m[:notes] == "alias" && m[:alias_target]
            next if m[:aliasResolved]
            tgt = by_name[m[:alias_target]]
            next unless tgt
            inherited = tgt.slice(:visibility, :docVisibility)
            if m[:alias_inherits_visibility] && m.slice(:visibility, :docVisibility) != inherited
              m.merge!(inherited)
              changed = true
            end
            next unless tgt[:params]
            # A target that is ITSELF an as-yet-unresolved alias carries a
            # placeholder, not its real arity — wait for a later pass to fill it.
            next if tgt[:notes] == "alias" && !tgt[:aliasResolved]
            # A `delegate`-generated target NEVER gains a real arity (it forwards
            # to something the static walker can't see), so its empty params are a
            # placeholder too. Resolving against it would stamp `aliasResolved` on
            # a `[0-0]` that means "unknown", re-arming the very false mismatches
            # this skip exists to remove — one hop removed, through the alias.
            # Leaving the alias unresolved makes it forward-like in its own right,
            # which is exactly what it is.
            next if tgt[:notes] == "delegate"
            m[:params] = tgt[:params].map(&:dup)
            # Records that the target WAS found, even when it legitimately takes
            # no arguments. Without this flag an alias to a zero-arg method is
            # shape-identical to one whose target was never found, and consumers
            # (arity.ts `isForwardingRubyEntry`) would drop a genuinely checkable
            # pair as if its arity were unknown.
            m[:aliasResolved] = true
            changed = true
          end
        end
      end
      break unless changed
    end

    all.each_value do |info|
      [:instanceMethods, :classMethods].each do |bucket|
        info[bucket].each do |m|
          m.delete(:alias_target)
          m.delete(:alias_inherits_visibility)
        end
      end
    end
  end

  # The types a `method_missing` send receiver reads as, which Ruby leaves to
  # the value at run time: `execution_strategy` is
  # `ActiveRecord.migration_strategy.new(self)` (migration.rb:807-809, default
  # `DefaultStrategy` at active_record.rb:400-401), and `DefaultStrategy#connection`
  # is `migration.connection` (migration/default_strategy.rb:17-19) — whichever
  # adapter the pool opened.
  METHOD_MISSING_RECEIVER_TYPES = {
    ["ActiveRecord::Migration", "execution_strategy"] => ["ActiveRecord::Migration::DefaultStrategy"],
    ["ActiveRecord::Migration::DefaultStrategy", "connection"] => %w[
      ActiveRecord::ConnectionAdapters::PostgreSQLAdapter
      ActiveRecord::ConnectionAdapters::Mysql2Adapter
      ActiveRecord::ConnectionAdapters::TrilogyAdapter
      ActiveRecord::ConnectionAdapters::SQLite3Adapter
    ],
  }.freeze

  # The receiver of a `method_missing` body that forwards the missing name on:
  # `execution_strategy.send(method, *arguments, &block)` (migration.rb:1055)
  # names `execution_strategy`. Only a bare reader receiver whose first `send`
  # argument is `method_missing`'s own first parameter counts; anything else
  # forwards nowhere this extractor can follow.
  def method_missing_send_receiver(body, params_node)
    first = params_node.is_a?(Array) && params_node[1].is_a?(Array) && params_node[1][0]
    param = first.is_a?(Array) && first[0] == :@ident ? first[1] : nil
    return nil unless param
    found = nil
    visit = lambda do |n|
      next unless n.is_a?(Array) && found.nil?
      next if [:def, :defs].include?(n[0])
      if n[0] == :method_add_arg && n[1].is_a?(Array) && n[1][0] == :call &&
         n[1][1].is_a?(Array) && [:vcall, :var_ref].include?(n[1][1][0]) &&
         n[1][1][1].is_a?(Array) && n[1][1][1][0] == :@ident &&
         ident_name(n[1][3]) == "send"
        args = n[2].is_a?(Array) && n[2][0] == :arg_paren ? n[2][1] : nil
        args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
        args = args[1] if args.is_a?(Array) && args[0] == :args_add_star
        head = args.is_a?(Array) ? args[0] : nil
        if head.is_a?(Array) && head[0] == :var_ref && head[1].is_a?(Array) && head[1][1] == param
          found = n[1][1][1][1]
          next
        end
      end
      n.each { |c| visit.call(c) }
    end
    visit.call(body)
    found
  end

  # Emits `forwardedMethods` on a class whose `method_missing` forwards to a
  # reader it defines: the public instance methods the resolved receiver
  # declares, followed transitively through that receiver's own forwarding
  # `method_missing` (`Migration` -> `DefaultStrategy` -> the adapter). Names
  # only, for extra-surface scoring — never methods of the class, so
  # `parity:api` expects nothing new. A reader with no known type credits
  # nothing. Drops the transient `methodMissingSends` key.
  # Public: invoked by `run` per package and by the extractor unit test.
  public def resolve_method_missing_forwards!
    all = @classes.merge(@modules)
    forwarded = lambda do |fqn, info, seen|
      next [] if seen[fqn]
      seen[fqn] = true
      own = info[:instanceMethods] + ancestor_methods(fqn, info, :instanceMethods, all)
      (info[:methodMissingSends] || []).flat_map do |reader|
        next [] unless own.any? { |m| m[:name] == reader }
        (METHOD_MISSING_RECEIVER_TYPES[[fqn, reader]] || []).flat_map do |type|
          found = all[type]
          next [] unless found
          methods = found[:instanceMethods] + ancestor_methods(type, found, :instanceMethods, all)
          methods.select { |m| m[:visibility] == "public" }.map { |m| m[:name] } +
            forwarded.call(type, found, seen)
        end
      end
    end
    all.each do |fqn, info|
      next unless info[:methodMissingSends]
      names = forwarded.call(fqn, info, {}).uniq.sort
      info[:forwardedMethods] = names unless names.empty?
    end
    all.each_value { |info| info.delete(:methodMissingSends) }
  end

  # Methods an alias in `fqn`'s `bucket` can resolve against beyond its own
  # bucket, walking the ancestors the extractor recorded. For instance methods
  # that's the superclass chain plus each `include`d module's instance methods
  # (a module's own `include` is followed transitively); for class methods it's
  # the superclass chain plus each `extend`ed module's INSTANCE methods, since
  # `extend Foo` promotes Foo's instance methods to singleton methods.
  # Ancestors outside the package simply aren't in `all`, so their aliases stay
  # empty-param — best-effort, exactly as before.
  def ancestor_methods(fqn, info, bucket, all, seen = nil)
    seen ||= {}
    return [] if seen[fqn]
    seen[fqn] = true

    out = []
    # Mixins BEFORE the superclass: Ruby inserts included modules between the
    # class and its superclass, so an included override beats an inherited
    # definition. Statement order is reversed (a later `include` wins) while
    # names within one statement keep source order (`include A, B` puts A
    # first) — the ancestor order `Module#include` actually produces.
    mixin_key = bucket == :classMethods ? :extends : :includes
    mixin_groups = @include_groups[[fqn, mixin_key]] || [info[mixin_key]]
    mixin_groups.reverse_each do |group|
      group.each do |mod_name|
        found = lookup_ancestor(mod_name, fqn, all)
        next unless found
        out.concat(found[1][:instanceMethods])
        out.concat(ancestor_methods(found[0], found[1], :instanceMethods, all, seen))
      end
    end
    sup = lookup_ancestor(info[:superclass], fqn, all)
    if sup
      out.concat(sup[1][bucket])
      out.concat(ancestor_methods(sup[0], sup[1], bucket, all, seen))
    end
    out
  end

  # Resolve a `class X < Sup` / `include Mod` constant reference written inside
  # `from_fqn` to a recorded `[fqn, info]`. Tries the name as an absolute FQN
  # first, then as relative to each enclosing lexical scope (Ruby's own constant
  # lookup order), so `include Delegation` inside `ActiveRecord::Relation`
  # finds `ActiveRecord::Delegation`.
  def lookup_ancestor(name, from_fqn, all)
    return nil unless name

    # A leading `::` forces an absolute lookup: Ruby skips every lexical scope
    # and resolves against the top level only, so `include ::Foo` inside
    # `A::B` binds to `::Foo` even when `A::Foo` exists.
    if name.start_with?("::")
      absolute = name.delete_prefix("::")
      return all[absolute] ? [absolute, all[absolute]] : nil
    end

    # Resolved lexically — innermost enclosing scope outwards, top level LAST.
    # Checking `all[name]` up front would bind `include Delegation` inside
    # `ActiveRecord::Relation` to a top-level `::Delegation` in preference to
    # `ActiveRecord::Delegation`, which is the opposite of Ruby's rule.
    parts = from_fqn.split("::")
    while parts.any?
      candidate = (parts + [name]).join("::")
      return [candidate, all[candidate]] if all[candidate]
      parts.pop
    end
    all[name] ? [name, all[name]] : nil
  end

  # `class_attribute`/`cattr_accessor`/`mattr_accessor` (and their reader/writer
  # variants) metaprogram reader/writer/predicate accessors at both the class
  # and instance level. The static `def` walker can't see them, so their TS
  # ports (`partialInserts`, `defaultShard`, …) look novel without this. The
  # generated NAMES come from the leading positional symbols only
  # (`leading_symbol_args` stops at the options hash, so `default: :foo` is
  # never a method name); the options hash's `instance_*:` flags gate the
  # instance-level accessors. The two macro families gate differently, so the
  # rules below mirror each Rails source exactly:
  #
  # - class_attribute (activesupport core_ext/class/attribute.rb): class reader
  #   & writer always; class `?` only `if instance_predicate`; instance reader
  #   & writer default to `instance_accessor` (so `instance_accessor: false,
  #   instance_reader: true` still yields the instance reader); instance `?`
  #   only `if instance_predicate && instance_reader`. No predicate option ⇒
  #   predicate defaults true.
  # - cattr/mattr (activesupport core_ext/module/attribute_accessors.rb): class
  #   reader/writer always; instance reader/writer only when BOTH
  #   `instance_<x>` and `instance_accessor` are truthy (AND, both default
  #   true); no predicate.
  #
  # All generated methods are public — class_attribute defines them via a fresh
  # `class_eval` string, and mattr/cattr document them as public "even if this
  # method is called with a private or protected access modifier" — so the
  # enclosing visibility is intentionally ignored.
  #
  # NOT modeled: class_attribute inside `class << self` (attribute.rb:106-108
  # concats the delegators into `methods` unconditionally, so the instance
  # reader/writer are always emitted and ignore the `instance_*:` options). No
  # such call exists in the vendored lib, so the @in_sclass bucketing below is
  # faithful in practice.
  def process_mattr(args, reader:, writer:, predicate:, class_attr:)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    ia = option_bool(args, "instance_accessor")
    ia_val = ia.nil? ? true : ia
    ir = option_bool(args, "instance_reader")
    iw = option_bool(args, "instance_writer")

    if class_attr
      inst_reader = ir.nil? ? ia_val : ir
      inst_writer = iw.nil? ? ia_val : iw
      class_pred = predicate && option_bool(args, "instance_predicate") != false
      inst_pred = class_pred && inst_reader
    else
      inst_reader = (ir != false) && ia_val
      inst_writer = (iw != false) && ia_val
      class_pred = false
      inst_pred = false
    end

    leading_symbol_args(args).each do |name|
      add_mattr_accessor(target, "#{name}", reader, reader && inst_reader, [])
      add_mattr_accessor(target, "#{name}=", writer, writer && inst_writer,
                         [{ name: "value", kind: "required" }])
      add_mattr_accessor(target, "#{name}?", class_pred, inst_pred, [])
    end
    maybe_update_module_file(fqn, target)
  end

  def add_mattr_accessor(target, method_name, on_class, on_instance, params)
    return unless on_class || on_instance
    info = {
      name: method_name,
      visibility: "public",
      params: params,
      file: @current_file,
      line: @current_line,
      notes: "class_attribute",
    }
    target[:classMethods] << info if on_class
    target[:instanceMethods] << info.dup if on_instance
  end

  # Boolean value of a trailing-options-hash key (`instance_writer: false`),
  # or nil when the key is absent or not a literal true/false.
  def option_bool(args, key)
    list = positional_arg_list(args)
    return nil unless list.is_a?(Array)
    list.each do |el|
      next unless el.is_a?(Array) && el[0] == :bare_assoc_hash
      (el[1] || []).each do |assoc|
        next unless assoc.is_a?(Array) && assoc[0] == :assoc_new &&
                    assoc[1].is_a?(Array) && assoc[1][0] == :@label &&
                    assoc[1][1] == "#{key}:"
        v = assoc[2]
        if v.is_a?(Array) && v[0] == :var_ref && v[1].is_a?(Array) && v[1][0] == :@kw
          return v[1][1] == "true"
        end
        return nil
      end
    end
    nil
  end

  # `define_model_callbacks :save, :create` (activemodel/lib/active_model/callbacks.rb:109-126)
  # metaprograms one singleton method per (type, callback) pair —
  # `before_save`, `around_save`, `after_save`, … — via
  # `_define_<type>_model_callback`'s `klass.define_singleton_method`
  # (callbacks.rb:129-152). There is no `def before_save` anywhere in the `.rb`
  # for the `def` walker to find, so the faithful TS port of every one of them
  # reads as invented surface without this.
  #
  # The generated NAMES come from the leading positional symbols only
  # (`leading_symbol_args` stops at the options hash, so `only: :after` is never
  # a callback name), and the TYPES from `Array(options.delete(:only))`
  # (callbacks.rb:117), defaulting to `[:before, :around, :after]`
  # (callbacks.rb:114). A `only:` that is not a literal symbol or literal array
  # of symbols records nothing, so an unresolvable port stays novel.
  #
  # All three are singleton methods on the caller, so they land in
  # `classMethods` — and the caller is the class/module lexically enclosing the
  # macro, including the `included do` block AR calls it from
  # (activerecord/lib/active_record/callbacks.rb:412-416), which is the same
  # bucketing `class_attribute` already gets there.
  CALLBACK_TYPES = %w[before around after].freeze

  def process_define_model_callbacks(args)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    only = option_symbols(args, "only")
    types = only.nil? ? CALLBACK_TYPES : only & CALLBACK_TYPES
    return if types.empty?

    leading_symbol_args(args).each do |callback|
      types.each do |type|
        target[:classMethods] << {
          name: "#{type}_#{callback}",
          visibility: "public",
          params: [
            { name: "args", kind: "rest" },
            { name: "options", kind: "keyword_rest" },
            { name: "block", kind: "block" },
          ],
          file: @current_file,
          line: @current_line,
          notes: "define_model_callbacks",
        }
      end
    end
    maybe_update_module_file(fqn, target)
  end

  # Symbol value(s) of a trailing-options-hash key, in the two shapes Ruby's
  # `Array(...)` coercion collapses: a bare symbol (`only: :after`) and an array
  # literal of symbols (`only: [:before, :after]`). Nil when the key is absent;
  # `[]` when it is present but not one of those literal shapes, so a caller
  # cannot mistake "unreadable" for "defaulted".
  def option_symbols(args, key)
    list = positional_arg_list(args)
    return nil unless list.is_a?(Array)
    list.each do |el|
      next unless el.is_a?(Array) && el[0] == :bare_assoc_hash
      (el[1] || []).each do |assoc|
        next unless assoc.is_a?(Array) && assoc[0] == :assoc_new &&
                    assoc[1].is_a?(Array) && assoc[1][0] == :@label &&
                    assoc[1][1] == "#{key}:"
        v = assoc[2]
        return [] unless v.is_a?(Array)
        return [symbol_name(v)].compact if %i[symbol_literal dyna_symbol].include?(v[0])
        return [] unless v[0] == :array
        elements = v[1]
        return [] unless elements.is_a?(Array)
        return elements.filter_map { |e| symbol_name(e) }
      end
    end
    nil
  end

  def process_scope(args)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    names = extract_symbol_args(args)
    return if names.empty?

    target[:classMethods] << {
      name: names[0],
      visibility: "public",
      params: scope_lambda_params(args),
      file: @current_file,
      line: @current_line,
      notes: "scope",
    }
  end

  def scope_lambda_params(args)
    list = positional_arg_list(args)
    return [] unless list.is_a?(Array)
    body = list.find { |el| el.is_a?(Array) && el[0] == :lambda }
    return extract_params(lambda_block_params(list)) unless body
    params = body[1]
    params = params[1] if params.is_a?(Array) && params[0] == :paren
    extract_params(params)
  end

  def lambda_block_params(list)
    call = list.find do |el|
      next false unless el.is_a?(Array) && el[0] == :method_add_block
      callee = el[1]
      callee = callee[1] if callee.is_a?(Array) && callee[0] == :method_add_arg
      callee.is_a?(Array) && %i[fcall vcall].include?(callee[0]) &&
        %w[lambda proc].include?(callee.dig(1, 1))
    end
    block_var = call && call[2].is_a?(Array) ? call[2][1] : nil
    block_var.is_a?(Array) && block_var[0] == :block_var ? block_var[1] : nil
  end

  def process_scope_from_arg_paren(args)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    names = extract_symbol_args_from_paren(args)
    return if names.empty?

    target[:classMethods] << {
      name: names[0],
      visibility: "public",
      params: scope_lambda_params(args),
      file: @current_file,
      line: @current_line,
      notes: "scope",
    }
  end

  # `delegate :a, :b, to: :all` generates instance methods `a`/`b` that forward
  # to the target. The leading positional symbols are the generated methods; a
  # leading splat of a symbol-array constant (`delegate(*QUERYING_METHODS, to:
  # :all)`) is expanded via @const_symbol_arrays. Only `… to:` forms are
  # recorded — that's the static-resolvable surface (dynamic targets are
  # skipped; `delegate_missing_to` is process_delegate_missing_to). `prefix: true`
  # and `prefix: :name` rename to `<to>_method` / `<name>_method`
  # (devise-security's `models/password_archivable.rb:20`). `private:` is NOT
  # modeled: it appears only in doc comments across the vendored lib.
  def process_delegate(args, force_class: false)
    list = positional_arg_list(args)
    names = []
    has_to = false
    prefix = nil

    visit = lambda do |node|
      return unless node.is_a?(Array)
      case node[0]
      when :symbol_literal, :dyna_symbol
        nm = symbol_name(node)
        names << nm if nm
      when :bare_assoc_hash
        if assoc_has_key?(node, "to:")
          has_to = true
          prefix = delegate_prefix(node)
        else
          # Forwardable's `delegate empty?: :@event_queue` (`listen/event/queue.rb:42`):
          # each label is a delegated method name.
          (node[1] || []).each do |a|
            next unless a.is_a?(Array) && a[0] == :assoc_new && a[1].is_a?(Array) && a[1][0] == :@label
            names << a[1][1].delete_suffix(":")
            has_to = true
          end
        end
      when :args_add_star
        # [:args_add_star, before_list, star_arg, *after_args]
        node[1].each { |e| visit.call(e) } if node[1].is_a?(Array)
        star = node[2]
        if star.is_a?(Array) && star[0] == :var_ref &&
           star[1].is_a?(Array) && star[1][0] == :@const
          (@const_symbol_arrays.dig(current_fqn, star[1][1]) || []).each { |s| names << s }
        end
        node[3..].each { |e| visit.call(e) }
      end
    end

    if list.is_a?(Array) && list[0] == :args_add_star
      visit.call(list)
    elsif list.is_a?(Array)
      list.each { |el| visit.call(el) }
    end

    return unless has_to
    return if names.empty?

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    bucket = (@in_sclass || force_class) ? :classMethods : :instanceMethods
    names.each do |name|
      target[bucket] << {
        name: prefix ? "#{prefix}_#{name}" : name,
        visibility: "public",
        params: [],
        file: @current_file,
        line: @current_line,
        notes: "delegate",
      }
    end
    maybe_update_module_file(fqn, target)
  end

  def delegate_prefix(hash_node)
    value_of = lambda do |label|
      pair = (hash_node[1] || []).find do |a|
        a.is_a?(Array) && a[0] == :assoc_new && a[1].is_a?(Array) && a[1][0] == :@label && a[1][1] == label
      end
      pair && pair[2]
    end
    prefix = value_of.call("prefix:")
    return unless prefix.is_a?(Array)
    return symbol_name(value_of.call("to:")) if prefix[0] == :var_ref && ident_name(prefix[1]) == "true"

    symbol_name(prefix) if %i[symbol_literal dyna_symbol].include?(prefix[0])
  end

  def process_delegate_missing_to
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    {
      "respond_to_missing?" => "def respond_to_missing?(name, include_private = false); end",
      "method_missing" => "def method_missing(method, ...); end",
    }.each do |name, source|
      target[:instanceMethods] << {
        name: name,
        visibility: "public",
        params: extract_params(find_params(Ripper.sexp(source)[1][0])),
        file: @current_file,
        line: @current_line,
        notes: "delegate_missing_to",
      }
    end
    maybe_update_module_file(fqn, target)
  end

  # Forwardable's `def_delegators :@errors, :each, :clear, :empty?, :size, :uniq!`
  # generates one public instance method per symbol AFTER the accessor, each
  # forwarding to the target. The accessor is the first positional argument,
  # an ivar (`:@errors`), a reader name (`:request`,
  # omniauth_openid_connect's `def_delegator :request, :params`) or a string,
  # and is dropped. `aliasing` is the singular `def_delegator :@a, :b, :c`, which
  # defines only its last argument.
  def process_def_delegators(args, aliasing: false)
    list = positional_arg_list(args)
    names = []

    visit = lambda do |node|
      return unless node.is_a?(Array)
      case node[0]
      when :symbol_literal, :dyna_symbol
        nm = symbol_name(node)
        names << nm if nm
      end
    end

    list.drop(1).each { |el| visit.call(el) } if list.is_a?(Array) && list[0] != :args_add_star
    names = names.last(1) if aliasing
    return if names.empty?

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    bucket = @in_sclass ? :classMethods : :instanceMethods
    names.each do |name|
      target[bucket] << {
        name: name,
        visibility: "public",
        params: [],
        file: @current_file,
        line: @current_line,
        notes: "delegate",
      }
    end
    maybe_update_module_file(fqn, target)
  end

  # `define_column_methods :integer, :string, …` (connection_adapters schema
  # definitions) defines one PUBLIC instance method per symbol on the enclosing
  # `ColumnMethods` module via `module_eval "def #{type}(*names, **options) …"`.
  # The symbols ARE the generated method names (no suffix) — this is the column
  # DSL (`t.integer`, `t.json`) that the static extractor can't otherwise see.
  # See RFC 0025 `extractor-capture-enumerable-metaprogrammed-surface`.
  def process_define_column_methods(args)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target

    names = extract_symbol_args(args)
    return if names.empty?

    params = [
      { name: "names", kind: "rest" },
      { name: "options", kind: "keyword_rest" },
    ]
    names.each do |name|
      target[:instanceMethods] << {
        name: name,
        visibility: "public",
        params: params,
        file: @current_file,
        line: @current_line,
        notes: "define_column_methods",
      }
    end
    maybe_update_module_file(fqn, target)
  end

  # `LookupContext.register_detail(:x) { … }`
  # (actionview/lib/action_view/lookup_context.rb:21-34) defines `default_x`
  # with `Accessors.define_method` and `x` / `x=` through `Accessors.module_eval`,
  # so the three methods exist only once each call runs.
  def process_register_detail(args)
    return unless current_fqn == "ActionView::LookupContext"

    target = @modules["ActionView::LookupContext::Accessors"]
    return unless target

    extract_symbol_args(args).each do |name|
      target[:instanceMethods] << {
        name: "default_#{name}", visibility: "public", params: [],
        file: @current_file, line: @current_line, notes: "register_detail",
      }
      target[:instanceMethods] << {
        name: name, visibility: "public", params: [],
        file: @current_file, line: @current_line, notes: "register_detail",
      }
      target[:instanceMethods] << {
        name: "#{name}=", visibility: "public", params: [{ name: "value", kind: "required" }],
        file: @current_file, line: @current_line, notes: "register_detail",
      }
    end
  end

  # `define_method "<name>" do … end` / `define_method(:name) { … }` with a name
  # that is a plain literal. The block's parameters become the method's params,
  # so a metaprogrammed method carries the same arity information a literal
  # `def` would. A name that isn't a bare literal (an interpolation, a local
  # variable, a constant) is skipped, never guessed — the loop-unrolled
  # interpolation case is handled by process_each_metaprogramming instead.
  def process_define_method_block(node)
    call = node[1]
    call = call[1] if call.is_a?(Array) && call[0] == :method_add_arg
    singleton = call.is_a?(Array) && %i[command fcall].include?(call[0]) && ident_name(call[1]) == "define_singleton_method"
    if singleton && (target = @classes[current_fqn] || @modules[current_fqn])
      collect_assigned_ivars(block_body_node(node[2]), target[:classIvars] ||= Set.new)
    end
    name, args = meta_call_parts(node[1])
    return false unless name == "define_method"
    process_define_method(args, block_params_node(node[2]), block_body_node(node[2]))
  end

  def process_define_method(args, params_node, body = nil)
    # Umbrella scans harvest no methods (see scan_umbrella_file).
    return false if @scanning_umbrella

    list = positional_arg_list(args)
    return false unless list.is_a?(Array)
    name = literal_method_name(list[0])
    return false unless name

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return false unless target

    record_metaprogrammed_method(fqn, target, name, extract_params(params_node, method(:string_opener_at)), "define_method",
                                 body: body, params_node: params_node)
    maybe_update_module_file(fqn, target)
    true
  end

  # Unrolls a literal-array `.each` loop that metaprograms methods whose names
  # interpolate the loop variable (abstract_controller/callbacks.rb:230):
  #
  #   [:before, :after, :around].each do |callback|
  #     define_method "#{callback}_action" do |*names, &blk| … end
  #     alias_method :"append_#{callback}_action", :"#{callback}_action"
  #   end
  #
  # Emits one entry per generated name (twelve, above). Only names that derive
  # from the loop variable are unrolled — an interpolation of it, or the bare
  # variable itself: a loop-invariant literal name would otherwise be recorded
  # once per member, and it is already picked up by the plain
  # define_method/alias_method recorders during the generic descent. Returns
  # true when it emitted anything.
  def process_each_metaprogramming(node)
    return false if @scanning_umbrella

    call = node[1]
    return false unless call.is_a?(Array) && call[0] == :call
    return false unless ident_name(call[3]) == "each"
    members = each_loop_members(call[1])
    if members.nil? || members.empty?
      defer_const_loop(node) if const_name(call[1])
      return false
    end

    block = node[2]
    return false unless block.is_a?(Array) &&
                        [:do_block, :brace_block].include?(block[0])
    loop_var = block_param_name(block)
    return false unless loop_var

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return false unless target

    emitted = false
    each_loop_delegate(block[2]) do |list|
      members.each do |member|
        name = unrolled_name(list[0], loop_var, member)
        next unless name
        record_metaprogrammed_method(fqn, target, name, [], "delegate")
        emitted = true
      end
    end
    each_metaprogramming_call(block[2]) do |kind, args, params_node, body|
      list = positional_arg_list(args)
      next unless list.is_a?(Array)
      members.each do |member|
        name = unrolled_name(list[0], loop_var, member)
        next unless name
        if kind == "define_method"
          record_metaprogrammed_method(fqn, target, name, extract_params(params_node, method(:string_opener_at)), "define_method",
                                       body: body, params_node: params_node, looped: true)
        else
          old = list[1] && unrolled_name(list[1], loop_var, member)
          record_metaprogrammed_method(fqn, target, name, [], "alias", alias_target: old)
        end
        emitted = true
      end
    end
    maybe_update_module_file(fqn, target) if emitted
    emitted
  end

  # Park a `CONST.each` codegen loop whose constant is still unknown, together
  # with enough walker state to replay it verbatim later.
  def defer_const_loop(node)
    return if @scanning_umbrella || @replaying_const_loops
    @pending_const_loops << {
      node: node,
      file: @current_file,
      line: @current_line,
      namespace_stack: @namespace_stack.dup,
      visibility_stack: @visibility_stack.dup,
      in_sclass: @in_sclass,
      module_function_stack: @module_function_stack.dup,
    }
  end

  C_BUILTIN_CONSTANTS = {
    "rb_cObject" => "Object", "rb_eStandardError" => "StandardError",
    "rb_mEnumerable" => "Enumerable", "rb_mKernel" => "Kernel",
    "rb_mComparable" => "Comparable",
  }.freeze

  public def process_c_ext_dir(ext_dir, file_overrides = {}, superclasses_only: false)
    files = Dir.glob(File.join(ext_dir, "*.c")).sort.map { |f| [f, File.read(f)] }
    vars = C_BUILTIN_CONSTANTS.dup
    decl = /(?:(\w+)\s*=\s*)?rb_define_(class|module)(_under)?\(\s*(?:(\w+)\s*,\s*)?"(\w+)"\s*(?:,\s*(\w+)\s*)?\)/
    loop do
      changed = false
      files.each do |filepath, source|
        source.each_line.with_index(1) do |text, line|
          text.scan(decl) do |var, kind, under, owner_var, name, super_var|
            next if under && !vars[owner_var]
            fqn = under ? "#{vars[owner_var]}::#{name}" : name
            if var && var != "dummy" && vars[var] != fqn
              abort "#{filepath}:#{line}: #{var} reassigned from #{vars[var]} to #{fqn}" if vars[var] && !C_BUILTIN_CONSTANTS.key?(var)
              vars[var] = fqn
              changed = true
            end
            next if kind == "class" && super_var && !vars[super_var]
            superclass = super_var && vars[super_var] != "Object" ? vars[super_var] : nil
            if (known = @classes[fqn] || @modules[fqn])
              known[:superclass] ||= superclass if kind == "class"
              next
            end
            next if superclasses_only
            owner = under && @classes[vars[owner_var]]
            @current_file = file_overrides[File.basename(filepath)] || owner&.dig(:file) || c_conventional_file(fqn)
            info = new_class_info(name, fqn)
            if kind == "class"
              info[:superclass] = superclass
              @classes[fqn] = info
            else
              @modules[fqn] = info
            end
            changed = true
          end
        end
      end
      break unless changed
    end
    return if superclasses_only

    params_by_func = {}
    files.each do |_, source|
      source.scan(/^(?:static\s+)?VALUE\s*\n?\s*(\w+)\s*\(([^)]*)\)\s*\{/) do |func, list|
        params_by_func[func] = list.split(",").map { |p| p.strip.split(/[\s*]+/).last }
      end
    end

    error_codes = {}
    errorcodes_def = File.join(ext_dir, "errorcodes.def")
    if File.file?(errorcodes_def)
      klass = nil
      File.read(errorcodes_def).each_line.with_index(1) do |text, line|
        if (m = text.match(/define_error_class\(\s*"(\w+)"\s*,\s*(?:NULL|"(\w+)")\s*\)/))
          superclass = m[2] ? error_codes[m[2]] : "PG::ServerError"
          abort "#{errorcodes_def}:#{line}: unknown parent #{m[2]}" unless superclass
          fqn = "PG::#{m[1]}"
          @current_file = file_overrides["pg_errors.c"] || c_conventional_file(fqn)
          klass = fqn
          if (known = @classes[fqn])
            known[:superclass] ||= superclass
            next
          end
          info = new_class_info(m[1], fqn)
          info[:superclass] = superclass
          @classes[fqn] = info
        elsif (m = text.match(/register_error_class\(\s*"(\w+)"\s*,\s*klass\s*\)/))
          error_codes[m[1]] = klass
        end
      end
    end

    files.each do |filepath, source|
      vendor_file = filepath.start_with?("#{VENDOR_ROOT}/") ? filepath.delete_prefix("#{VENDOR_ROOT}/") : nil
      source.each_line.with_index(1) do |text, line|
        text.scan(/rb_define_const\(\s*(\w+)\s*,\s*"(\w+)"/) do |owner_var, name|
          owner = @classes[vars[owner_var]] || @modules[vars[owner_var]]
          next unless owner
          (@file_constants[owner[:file]] ||= {})[name] = { kind: "c", namespace: vars[owner_var] }
        end
        text.scan(/\bpg_define_coder\(\s*"(\w+)"\s*,\s*\w+\s*,\s*\w+\s*,\s*(\w+)\s*\)/) do |name, nsp_var|
          target = @classes["#{vars[nsp_var]}::#{name}"]
          next unless target
          if %w[rb_mPG_BinaryEncoder rb_mPG_BinaryDecoder].include?(nsp_var) && vars["rb_mPG_BinaryFormatting"]
            target[:includes] << vars["rb_mPG_BinaryFormatting"]
          end
          coder_method =
            if %w[rb_mPG_BinaryEncoder rb_mPG_TextEncoder].include?(nsp_var) then "encode"
            elsif %w[rb_mPG_BinaryDecoder rb_mPG_TextDecoder].include?(nsp_var) then "decode"
            end
          if coder_method
            target[:instanceMethods] << { file: target[:file], line: line, vendorFile: vendor_file, name: coder_method,
                                          visibility: "public", params: c_method_params(nil, -1) }
          end
          (@file_constants[target[:file]] ||= {})["CFUNC"] = { kind: "c", namespace: target[:fqn] }
        end
        if (start = text =~ /\brb_(?:define|include|extend)_\w*\s*\(/) && text[start..].count("(") > text[start..].count(")")
          abort "#{filepath}:#{line}: rb_define_ call spans lines"
        end
        text.scan(/rb_(define_method|define_private_method|define_protected_method|define_singleton_method|define_module_function|define_alias|define_attr|include_module|extend_object)\s*\(\s*(\w+)\s*,\s*(?:"([^"]+)"|(\w+))\s*(?:,\s*"?([\w=?!\[\]]+)"?\s*)?(?:,\s*(-?\d+)\s*)?/) do |call, owner_var, name, arg_var, func, argc|
          target_fqn = vars[owner_var]
          target = @classes[target_fqn] || @modules[target_fqn]
          next unless target
          entry = { file: target[:file], line: line, vendorFile: vendor_file }
          case call
          when "include_module"
            target[:includes] << vars[arg_var] if vars[arg_var]
          when "extend_object"
            target[:extends] << vars[arg_var] if vars[arg_var]
          when "define_alias"
            target[:instanceMethods] << entry.merge(name: name, visibility: "public", params: [], notes: "alias", alias_target: func)
          when "define_attr"
            read = func
            write = argc
            target[:instanceMethods] << entry.merge(name: name, visibility: "public", params: [], reader: true) if read == "1"
            target[:instanceMethods] << entry.merge(name: "#{name}=", visibility: "public", params: [{ name: "value", kind: "required" }]) if write == "1"
          else
            method_info = entry.merge(name: name, visibility: call.include?("private") ? "private" : call.include?("protected") ? "protected" : "public",
                                      params: c_method_params(params_by_func[func], argc.to_i))
            if call == "define_singleton_method"
              target[:classMethods] << method_info
            elsif call == "define_module_function"
              target[:classMethods] << method_info
              target[:instanceMethods] << method_info.merge(visibility: "private")
            else
              target[:instanceMethods] << method_info
            end
          end
        end
      end
    end
  end

  def c_conventional_file(fqn)
    segments = fqn.split("::").drop(1)
    segments = [fqn] if segments.empty?
    segments.map { |s| s.gsub(/([a-z\d])([A-Z])/, '\1_\2').gsub(/([A-Z]+)([A-Z][a-z])/, '\1_\2').downcase }.join("/") + ".rb"
  end

  def c_method_params(c_params, argc)
    return [{ name: "args", kind: "rest" }] if argc.negative?
    names = (c_params || []).drop(1)
    (0...argc).map { |i| { name: names[i] || "arg#{i}", kind: "required" } }
  end

  # Replay the deferred `CONST.each` loops now that every file in the package
  # has been seen, so the constant store is complete. Called from the driver
  # beside dedupe_define_methods! / resolve_aliases!.
  public def resolve_pending_const_loops!
    pending = @pending_const_loops
    @pending_const_loops = []
    @replaying_const_loops = true
    saved = [@current_file, @current_line, @namespace_stack, @visibility_stack,
             @in_sclass, @module_function_stack]
    pending.each do |entry|
      @current_file = entry[:file]
      @current_line = entry[:line]
      @namespace_stack = entry[:namespace_stack]
      @visibility_stack = entry[:visibility_stack]
      @in_sclass = entry[:in_sclass]
      @module_function_stack = entry[:module_function_stack]
      process_each_metaprogramming(entry[:node])
    end
    @current_file, @current_line, @namespace_stack, @visibility_stack,
      @in_sclass, @module_function_stack = saved
  ensure
    @replaying_const_loops = false
  end

  def record_metaprogrammed_method(fqn, target, name, params, notes, alias_target: nil, body: nil, params_node: nil, looped: false)
    entry = {
      name: name,
      visibility: current_visibility.to_s,
      params: params,
      file: @current_file,
      line: @current_line,
      notes: notes,
    }
    entry[:signatureUnknown] = true if notes == "define_method" && body.nil?
    entry[:looped] = true if looped
    record_body_facts(entry, body, params_node, fqn) if body
    collect_assigned_ivars(body, @in_sclass ? (target[:classIvars] ||= Set.new) : (target[:ivars] ||= Set.new)) if body
    # Same as process_alias_method: the alias inherits the target's arity, so
    # record the target for resolve_aliases! to copy params from.
    entry[:alias_target] = alias_target if alias_target
    # Same bucketing rule as process_def: `class << self` and `module_function`
    # both make the generated method a class method.
    on_class = @in_sclass || (@module_function_stack.last && @modules[fqn])
    target[on_class ? :classMethods : :instanceMethods] << entry
  end

  # VISIBILITY_ARMS_RATIONALE: an `elsif` arm whose condition reads only a
  # visibility parameter, such as `elsif !include_private_methods && super(method, true)`
  # (`activemodel/lib/active_model/attribute_methods.rb:528-533`), cannot answer
  # differently from its sibling arm in trails, which has no runtime visibility
  # (docs/porting/visibility.md § "Method visibility is compile-time only"). The arm, and the
  # calls inside it, are dropped from the calls, call-argument and skeleton
  # facts every gate compares, and the entry is marked `visibilityArms`.
  VISIBILITY_PARAM_NAMES = %w[include_private include_private_methods include_all include_priv priv].freeze

  def visibility_params(_entry)
    VISIBILITY_PARAM_NAMES
  end

  # The body with every visibility-only `elsif` arm spliced out of its chain,
  # or `body` itself (the same object) when there is none.
  def drop_visibility_arms(node, params)
    return node unless node.is_a?(Array)

    if %i[if elsif].include?(node[0]) && visibility_arm?(node[3], params)
      rest = drop_visibility_arms(node[3][3], params)
      return drop_visibility_arms([node[0], node[1], node[2], rest], params)
    end
    mapped = node.map { |child| drop_visibility_arms(child, params) }
    mapped.each_with_index.all? { |child, i| child.equal?(node[i]) } ? node : mapped
  end

  def visibility_arm?(node, params)
    node.is_a?(Array) && node[0] == :elsif && visibility_condition?(node[1], params)
  end

  # A condition built only of `!`, `&&` / `and`, references to a visibility
  # parameter, and calls whose last argument is the literal `true`, reading at
  # least one visibility parameter.
  def visibility_condition?(cond, params)
    seen = [false]
    visibility_operand?(cond, params, seen) && seen[0]
  end

  def visibility_operand?(cond, params, seen)
    return false unless cond.is_a?(Array)

    case cond[0]
    when :unary then %i[! not].include?(cond[1]) && visibility_operand?(cond[2], params, seen)
    when :binary
      %i[&& and].include?(cond[2]) && visibility_operand?(cond[1], params, seen) &&
        visibility_operand?(cond[3], params, seen)
    when :var_ref
      return false unless cond[1][0] == :@ident && params.include?(cond[1][1])

      seen[0] = true
    when :paren then cond[1].is_a?(Array) && cond[1].length == 1 && visibility_operand?(cond[1][0], params, seen)
    else trailing_true_call?(cond)
    end
  end

  def trailing_true_call?(node)
    args = { super: 1, method_add_arg: 2, command: 2, command_call: 4 }[node[0]]&.then { |i| node[i] }
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    return false unless args.is_a?(Array) && args[0] == :args_add_block && args[1].is_a?(Array)

    last = args[1].last
    last.is_a?(Array) && last[0] == :var_ref && last[1] == [:@kw, "true", last[1][2]]
  end

  # The body-derived half of a method entry: every fact the manifest carries
  # about a method body, so a `define_method`-generated entry is
  # indistinguishable from a `def`-written one rather than reading as a
  # zero-call, dep-less, option-key-less method (RFC 0126). Both the literal
  # `def` paths and the metaprogrammed one go through here, so the two cannot
  # drift back apart.
  def record_body_facts(entry, body, params_node, fqn)
    mark_symbol_discriminated(entry[:params], body)
    entry[:takesBlock] = true if entry[:params].any? { |p| p[:kind] == "block" } || body_takes_block?(body)
    dep_info = detect_deps(body)
    compared = drop_visibility_arms(body, visibility_params(entry))
    entry[:visibilityArms] = true unless compared.equal?(body)
    calls, weak_calls, call_receivers, call_receiver_names, string_eval_calls =
      collect_method_calls(compared, params_node)
    entry[:deps] = dep_info[:deps] unless dep_info[:deps].empty?
    entry[:depRefs] = dep_info[:depRefs] unless dep_info[:depRefs].empty?
    entry[:calls] = calls unless calls.empty?
    entry[:weakCalls] = weak_calls unless weak_calls.empty?
    entry[:callReceivers] = call_receivers unless call_receivers.empty?
    entry[:callReceiverNames] = call_receiver_names unless call_receiver_names.empty?
    entry[:stringEvalCalls] = string_eval_calls unless string_eval_calls.empty?
    call_args = collect_call_args(compared, params_node)
    entry[:callArgs] = call_args unless call_args.empty?
    skeleton = collect_method_skeleton(compared)
    entry[:skeleton] = skeleton unless skeleton.empty?
    opt_keys = collect_option_keys(body, entry[:params], fqn)
    entry[:option_keys] = opt_keys unless opt_keys.empty?
    record_file_hash_keys(opt_keys)
    record_file_hash_keys(collect_ivar_option_keys(body))
    digest = body_digest(body)
    entry[:bodyDigest] = digest if digest
    @returns_block_self = entry[:name]
    chains = entry[:name] == "each" ? nil : returns_block_chains(body)
    if chains
      entry[:returnsBlock] = true
      entry[:returnsBlockVia] = chains.uniq unless chains.any?(&:empty?)
    end
  end

  # Every value-producing position of a body: its last statement, each arm of
  # a final `if` / `unless` / ternary / `case`, and a `begin` / `def` body's
  # main statements, `rescue` arms and `else`. An `ensure` produces no value.
  # How each value-producing position answers the block, or nil: `[]` for a
  # `yield`, and for a block handed on, the methods it passes through, every
  # one of which must answer its own block for the value to arrive.
  def returns_block_chains(body)
    if body.is_a?(Array) && body[0] == :bodystmt
      arms = [body[1]]
      rescue_arm = body[2]
      while rescue_arm.is_a?(Array) && rescue_arm[0] == :rescue
        arms << rescue_arm[3]
        rescue_arm = rescue_arm[4]
      end
      arms << body[3] if body[3].is_a?(Array)
      return any_chains(arms)
    end
    last = body.is_a?(Array) && body[0].is_a?(Array) ? body.last : body
    return nil unless last.is_a?(Array)
    case last[0]
    when :yield, :yield0
      [[]]
    when :method_add_block
      return nil if iterator_call?(block_call_name(last[1]))
      inner = returns_block_chains(last[2].is_a?(Array) ? last[2][2] : nil)
      inner&.map { |chain| [returns_block_callee(last[1]), *chain] }
    when :method_add_arg, :command, :command_call, :call
      forwards_block?(last) ? [[returns_block_callee(last)]] : nil
    when :if, :unless, :elsif, :ifop, :when, :in
      any_chains([last[2], last[3]])
    when :else, :begin, :paren
      returns_block_chains(last[1])
    when :if_mod, :unless_mod, :case
      returns_block_chains(last[2])
    end
  end

  def any_chains(arms)
    chains = arms.filter_map { |arm| returns_block_chains(arm) }.flatten(1)
    chains.empty? ? nil : chains
  end

  # A call whose own return value is not its block's: an iterator answers its
  # receiver (or an Enumerator), `define_method` its Symbol, aws-sdk-s3's
  # `upload_stream` a boolean and redis-rb's `pipelined` the replies.
  ITERATOR_CALLS = %w[
    each each_with_index each_with_object each_pair each_key each_value
    each_line each_char each_slice each_child each_entry reverse_each times upto downto step
    loop foreach delete_if keep_if
    define_method define_singleton_method upload_stream pipelined
  ].freeze

  def iterator_call?(name)
    ITERATOR_CALLS.include?(name) || name&.start_with?("each_")
  end

  # The method a block is handed to, for the reporter to ask whether it in
  # turn answers its block: `super` is the method itself.
  def returns_block_callee(call)
    return @returns_block_self if call.is_a?(Array) && %i[super zsuper].include?(call[0])
    block_call_name(call)
  end

  def block_call_name(call)
    return nil unless call.is_a?(Array)
    case call[0]
    when :method_add_arg then block_call_name(call[1])
    when :call, :command_call then call[3].is_a?(Array) ? call[3][1] : nil
    when :fcall, :command, :vcall then call[1].is_a?(Array) ? call[1][1] : nil
    end
  end

  # A `&block` (or anonymous `&`) handed on, not a `&:sym` proc, to a call
  # that answers its block's value.
  def forwards_block?(call)
    return false if iterator_call?(block_call_name(call))
    args = call.find { |el| el.is_a?(Array) && %i[arg_paren args_add_block].include?(el[0]) }
    args = args[1] if args && args[0] == :arg_paren
    return false unless args.is_a?(Array) && args[0] == :args_add_block && args[2] != false
    !(args[2].is_a?(Array) && %i[symbol_literal dyna_symbol].include?(args[2][0]))
  end

  # Members of an `.each` receiver, whichever way it is spelled: a literal
  # `[:a, :b]` / `%w[a b]` array (time_with_zone.rb:440), a constant resolving
  # to a symbol array (relation.rb's VALUE_METHODS), or a constant resolving to
  # a symbol-keyed Hash, whose KEYS are the members (rfc4646.rb:32). Keeping
  # receiver resolution here — rather than in each recorder — is what makes
  # receiver kind and template kind (`define_method` vs `class_eval`)
  # independent instead of a hard-wired pair.
  def each_loop_members(node)
    node = name_preserving_map_receiver(node) || node
    literal_array_members(node) ||
      resolve_const_symbol_array(const_name(node)) ||
      resolve_const_symbol_hash_keys(const_name(node)) ||
      resolve_const_members(const_name(node), @const_word_arrays)
  end

  def name_preserving_map_receiver(node)
    return nil unless node.is_a?(Array) && node[0] == :method_add_arg
    call = node[1]
    return nil unless call.is_a?(Array) && call[0] == :call
    return nil unless %w[collect map].include?(ident_name(call[3]))
    paren = node[2]
    return nil unless paren.is_a?(Array) && paren[0] == :arg_paren
    block_arg = paren[1].is_a?(Array) && paren[1][0] == :args_add_block ? paren[1][2] : nil
    return nil unless %w[to_sym to_s].include?(literal_method_name(block_arg))
    call[1]
  end

  # Members of a literal `[:a, :b]` / `%w[a b]` receiver, as strings. Any
  # non-literal element (a constant, a splat, an interpolation) disqualifies the
  # whole array — an unrollable loop must be fully known.
  def literal_array_members(node)
    return nil unless node.is_a?(Array) && node[0] == :array
    elems = node[1]
    return nil unless elems.is_a?(Array)
    members = []
    elems.each do |el|
      name = literal_method_name(el)
      return nil unless name
      members << name
    end
    members
  end

  # A bare literal name: `:foo`, `"foo"`, or a `%w[]`/`%i[]` element. Returns
  # nil for anything interpolated or computed.
  def literal_method_name(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :symbol_literal
      symbol_name(node)
    when :@tstring_content
      node[1]
    when :string_literal, :dyna_symbol
      content = node[1]
      return nil unless content.is_a?(Array) && content[0] == :string_content
      parts = content[1..]
      return nil unless parts.length == 1
      part = parts[0]
      part.is_a?(Array) && part[0] == :@tstring_content ? part[1] : nil
    end
  end

  # Resolve a name node for one unrolled loop member. Every part must be either
  # literal text or an interpolation of exactly `loop_var`, and at least one
  # such interpolation must be present; anything else returns nil.
  def unrolled_name(node, loop_var, member)
    return nil unless node.is_a?(Array)
    # `define_method(name)` passes the loop variable itself rather than
    # interpolating it (rfc4646.rb:33), so the member IS the method name.
    return member if node[0] == :var_ref && ident_name(node[1]) == loop_var
    if node[0] == :method_add_arg && node[1].is_a?(Array) && node[1][0] == :call &&
       ident_name(node[1][3]) == "tr"
      recv = node[1][1]
      return nil unless recv.is_a?(Array) && %i[var_ref vcall].include?(recv[0]) &&
                        ident_name(recv[1]) == loop_var
      list = positional_arg_list(node[2])
      return nil unless list.is_a?(Array) && list.size == 2
      from, to = list.map { |n| n.is_a?(Array) && n[0] == :string_literal ? string_literal_value(n) : nil }
      return nil unless from && to
      return member.tr(from, to)
    end
    return nil unless [:string_literal, :dyna_symbol].include?(node[0])
    content = node[1]
    return nil unless content.is_a?(Array) && content[0] == :string_content
    out = +""
    saw_var = false
    content[1..].each do |part|
      return nil unless part.is_a?(Array)
      case part[0]
      when :@tstring_content
        out << part[1]
      when :string_embexpr
        return nil unless embexpr_var(part) == loop_var
        saw_var = true
        out << member
      else
        return nil
      end
    end
    saw_var && !out.empty? ? out : nil
  end

  # Yield each `define_method`/`alias_method` call in a loop body as
  # [command_name, args_node, block_params_node]. Does not descend into literal
  # `def`s (those are the extractor's normal business, not codegen).
  # Yields the positional arg list of every `delegate <name>, to: …` command in
  # an each-loop body — `Context::PROPERTIES.each { |name| delegate name, to: :context }`
  # (activerecord/lib/active_record/encryption/configurable.rb:15-18).
  def each_loop_delegate(node, &blk)
    return unless node.is_a?(Array)
    return if [:def, :defs].include?(node[0])
    if node[0] == :command && ident_name(node[1]) == "delegate"
      list = positional_arg_list(node[2])
      has_to = false
      walk = lambda do |n|
        next unless n.is_a?(Array)
        if n[0] == :bare_assoc_hash
          has_to = true if assoc_has_key?(n, "to:")
        else
          n.each { |c| walk.call(c) }
        end
      end
      walk.call(node[2])
      yield list if has_to && list.is_a?(Array) && !list.empty?
      return
    end
    node.each { |child| each_loop_delegate(child, &blk) if child.is_a?(Array) }
  end

  def each_metaprogramming_call(node, &blk)
    return unless node.is_a?(Array)
    return if [:def, :defs].include?(node[0])
    if node[0] == :method_add_block
      name, args = meta_call_parts(node[1])
      if name
        yield name, args, block_params_node(node[2]), block_body_node(node[2])
        return
      end
    else
      name, args = meta_call_parts(node)
      if name
        yield name, args, nil, nil
        return
      end
    end
    node.each { |child| each_metaprogramming_call(child, &blk) if child.is_a?(Array) }
  end

  # [command_name, args_node] when `node` is a `define_method`/`alias_method`
  # call in either the command (`define_method :x`) or paren
  # (`define_method(:x)`) form; [nil, nil] otherwise.
  def meta_call_parts(node)
    return [nil, nil] unless node.is_a?(Array)
    case node[0]
    when :command
      name = ident_name(node[1])
      %w[define_method alias_method].include?(name) ? [name, node[2]] : [nil, nil]
    when :method_add_arg
      fcall = node[1]
      return [nil, nil] unless fcall.is_a?(Array) && fcall[0] == :fcall
      name = ident_name(fcall[1])
      %w[define_method alias_method].include?(name) ? [name, node[2]] : [nil, nil]
    else
      [nil, nil]
    end
  end

  # The `[:params, …]` node of a `do`/`{}` block, or nil when it takes none.
  def block_params_node(block)
    return nil unless block.is_a?(Array) &&
                      [:do_block, :brace_block].include?(block[0])
    block_var = block[1]
    return nil unless block_var.is_a?(Array) && block_var[0] == :block_var
    params = block_var[1]
    params.is_a?(Array) && params[0] == :params ? params : nil
  end

  # The statement list of a `do`/`{}` block — the generated method's body, for
  # a `define_method(name) { … }`. See record_body_facts.
  def block_body_node(block)
    return nil unless block.is_a?(Array) &&
                      [:do_block, :brace_block].include?(block[0])
    block[2]
  end

  # Models the enumerable `class_eval`/`define_method` codegen loop
  #
  #   Relation::VALUE_METHODS.each do |name|
  #     method_name, _ =
  #       case name
  #       when *Relation::MULTI_VALUE_METHODS  then ["#{name}_values", …]
  #       when *Relation::SINGLE_VALUE_METHODS then ["#{name}_value", …]
  #       when *Relation::CLAUSE_METHODS       then ["#{name}_clause", …]
  #       end
  #     class_eval "def #{method_name}; end; def #{method_name}=(v); end"
  #   end
  #
  # (relation/query_methods.rb:162). The per-element `_value`/`_values`/`_clause`
  # suffix is chosen by a `case` over symbol-array constants defined in a DIFFERENT
  # file (relation.rb) — resolved here via @const_symbol_arrays, which persists
  # across files. Emits the generated reader (and `=` writer, when the template
  # has one) per member. Returns true when it consumed the node.
  def process_each_codegen(node)
    call = node[1]
    return false unless call.is_a?(Array) && call[0] == :call
    return false unless ident_name(call[3]) == "each"

    block = node[2]
    return false unless block.is_a?(Array) &&
                        [:do_block, :brace_block].include?(block[0])
    loop_var = block_param_name(block)
    return false unless loop_var
    # Both `do_block` and `brace_block` carry the body in slot 2 (a `bodystmt`
    # for `do … end`, a plain stmts list for `{ … }`); the recursive visitors
    # below handle either shape.
    body = block[2]

    # Local assigned from the `case` (the class_eval template interpolates it).
    name_local, suffix_map = codegen_name_mapping(body, loop_var)
    if name_local.nil? || suffix_map.empty?
      # No intermediate `<local> = case …` mapping: the template interpolates
      # the loop variable directly, so the receiver's own members are the
      # method names and there is no suffix
      # (`%w(year mon …).each { class_eval "def #{method_name}…" }`,
      # time_with_zone.rb:440-448).
      members = each_loop_members(call[1])
      return false unless members && !members.empty?
      name_local = loop_var
      suffix_map = [[members, ""]]
    end

    forms = codegen_def_forms(body, name_local)
    return false if forms.empty?

    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return false unless target

    template = codegen_template(body, name_local)

    suffix_map.each do |members, suffix|
      members.each do |member|
        base = "#{member}#{suffix}"
        defs = codegen_template_defs(template, base)
        forms.each do |prefix_in_def, suffix_in_def, form, takes_params|
          name = "#{prefix_in_def}#{base}#{suffix_in_def}"
          method_name = form == :writer ? "#{name}=" : name
          generated = defs[method_name]
          params =
            if generated
              extract_params(generated[:params])
            else
              form == :writer ? [{ name: "value", kind: "required" }] : []
            end
          entry = {
            name: method_name,
            visibility: "public",
            params: params,
            file: @current_file,
            line: @current_line,
            notes: "class_eval",
          }
          entry[:signatureUnknown] = true if generated.nil? && form == :reader && takes_params
          record_body_facts(entry, generated[:body], generated[:params], fqn) if generated
          target[:instanceMethods] << entry
        end
      end
    end
    maybe_update_module_file(fqn, target)
    true
  end

  # The block param of a `do`/`{}` block: `[:block_var, [:params, [[:@ident…]]…]]`.
  def block_param_name(block)
    block_var = block[1]
    return nil unless block_var.is_a?(Array) && block_var[0] == :block_var
    params = block_var[1]
    return nil unless params.is_a?(Array) && params[0] == :params
    required = params[1]
    return nil unless required.is_a?(Array) && required[0]
    ident_name(required[0])
  end

  # Find the loop's `<local> = case <loop_var> when *CONST then ["#{loop_var}SUF"…]`
  # assignment. Returns [local_name, [[members, suffix], …]] resolving each
  # `when *CONST` to its symbol members and the literal suffix that follows the
  # `#{loop_var}` interpolation. Both `massign` (`a, b = case…`) and single
  # `assign` are supported.
  def codegen_name_mapping(body, loop_var)
    assign = find_codegen_assign(body)
    return [nil, []] unless assign

    local, rhs = assign
    return [nil, []] unless rhs.is_a?(Array) && rhs[0] == :case

    pairs = []
    when_node = rhs[2]
    while when_node.is_a?(Array) && when_node[0] == :when
      members = when_star_members(when_node[1])
      suffix = when_branch_suffix(when_node[2], loop_var)
      pairs << [members, suffix] if members && !members.empty? && suffix
      when_node = when_node[3]
    end
    [local, pairs]
  end

  # Locate the first `massign`/`assign` whose RHS is a `case`; return
  # [first_lhs_local_name, case_node].
  def find_codegen_assign(body)
    result = nil
    visit = lambda do |n|
      return if result || !n.is_a?(Array)
      if n[0] == :massign || n[0] == :assign
        local = first_assign_local(n[1])
        result = [local, n[2]] if local && n[2].is_a?(Array) && n[2][0] == :case
        return if result
      end
      n.each { |c| visit.call(c) if c.is_a?(Array) }
    end
    visit.call(body)
    result
  end

  # First var-field ident from an `massign` lhs list or a single `assign` lhs.
  def first_assign_local(lhs)
    node = lhs
    node = node[0] if node.is_a?(Array) && node[0].is_a?(Array) # massign list
    return nil unless node.is_a?(Array) && node[0] == :var_field
    ident_name(node[1])
  end

  # Members of a `when *CONST` guard: `[:args_add_star, [], const_ref]`.
  def when_star_members(guard)
    return nil unless guard.is_a?(Array) && guard[0] == :args_add_star
    resolve_const_symbol_array(const_name(guard[2]))
  end

  # The literal suffix after the `#{loop_var}` interpolation in a branch's first
  # array element, e.g. `["#{name}_values", …]` → `"_values"`.
  def when_branch_suffix(branch_body, loop_var)
    return nil unless branch_body.is_a?(Array)
    first = branch_body[0]
    return nil unless first.is_a?(Array) && first[0] == :array
    elems = first[1]
    return nil unless elems.is_a?(Array) && elems[0].is_a?(Array)
    str = elems[0]
    return nil unless str[0] == :string_literal
    content = str[1]
    return nil unless content.is_a?(Array) && content[0] == :string_content
    parts = content[1..]
    # Expect `[:string_embexpr [loop_var]]` then `[:@tstring_content, suffix]`.
    embexpr = parts.find do |p|
      p.is_a?(Array) && p[0] == :string_embexpr && embexpr_var(p) == loop_var
    end
    return nil unless embexpr
    idx = parts.index(embexpr)
    tail = parts[idx + 1]
    return nil unless tail.is_a?(Array) && tail[0] == :@tstring_content
    tail[1]
  end

  def embexpr_var(node)
    inner = node[1]
    return nil unless inner.is_a?(Array) && inner[0].is_a?(Array)
    ref = inner[0]
    ref.is_a?(Array) && ref[0] == :var_ref ? ident_name(ref[1]) : nil
  end

  # Which `def` forms the class_eval/module_eval template defines relative to the
  # interpolated `name_local`, as [literal_suffix, :reader|:writer] pairs:
  # `def #{name_local}` is ["", :reader], `def #{name_local}=` is ["", :writer]
  # and `def #{name_local}_polymorphic_url` (polymorphic_routes.rb:158) is
  # ["_polymorphic_url", :reader]. The last element says whether the `def` opens
  # a parameter list. Reconstructs the template, replacing each
  # `#{name_local}` with a sentinel, then scans for `def <sentinel>` occurrences.
  # The sentinel is NUL (never present in Ruby source), so the `\s+` in the scan
  # can't ambiguously consume it the way a whitespace marker could.
  SENTINEL = "\0"
  def codegen_def_forms(body, name_local)
    template = codegen_template(body, name_local)
    return [] unless template
    forms = {}
    template.scan(/\bdef\s+(\w*)#{SENTINEL}(\w*[?!]?)(=?)[ \t]*(\(?)/) do |prefix, suffix, writer, paren|
      form = [prefix, suffix, writer == "=" ? :writer : :reader]
      forms[form] ||= paren == "("
    end
    forms.map { |form, takes_params| [*form, takes_params] }
  end

  # The `def`s a class_eval string template generates for one member, keyed by
  # generated method name, as `{ body:, params: }` — the same two nodes
  # process_def hands record_body_facts, so a template-written body carries the
  # calls, call args, skeleton and digest a literal `def` does (RFC 0126).
  # `command_recorder.rb:125-131` generates 43 methods this way, each whose body
  # is `record(:"#{method}", args, &block)`.
  #
  # The template is reconstructed with SENTINEL standing in for the interpolated
  # name (see codegen_template), so substituting `member_name` back in yields the
  # source Ruby would have evaluated. A template that does not parse standalone —
  # a fragment, an unbalanced `end`, a dropped interpolation that was carrying
  # syntax — records no body facts rather than being guessed at. Line numbers
  # inside the re-parse are meaningless; the entry keeps the class_eval call
  # site's `@current_line`.
  def codegen_template_defs(template, member_name)
    return {} unless template
    sexp =
      begin
        Ripper.sexp(template.gsub(SENTINEL, member_name))
      rescue StandardError, SyntaxError
        nil
      end
    return {} unless sexp
    out = {}
    collect_template_defs(sexp, out)
    out
  end

  def collect_template_defs(node, out)
    return unless node.is_a?(Array)
    if node[0] == :def
      name = ident_name(node[1])
      out[name] ||= { body: node[3], params: find_params(node) } if name
    end
    node.each { |child| collect_template_defs(child, out) if child.is_a?(Array) }
  end

  # Reconstruct the first `class_eval`/`module_eval` string template, substituting
  # `#{name_local}` interpolations with SENTINEL and dropping other interpolations.
  def codegen_template(body, name_local)
    str_node = nil
    visit = lambda do |n|
      return if str_node || !n.is_a?(Array)
      if [:command, :method_add_arg].include?(n[0])
        meth = n[0] == :command ? ident_name(n[1]) : nil
        if n[0] == :method_add_arg && n[1].is_a?(Array) && n[1][0] == :fcall
          meth = ident_name(n[1][1])
        end
        if %w[class_eval module_eval].include?(meth)
          str_node = first_string_literal(n[2])
          return if str_node
        end
      end
      n.each { |c| visit.call(c) if c.is_a?(Array) }
    end
    visit.call(body)
    return nil unless str_node

    content = str_node[1]
    return nil unless content.is_a?(Array) && content[0] == :string_content
    out = +""
    content[1..].each do |part|
      next unless part.is_a?(Array)
      case part[0]
      when :@tstring_content
        out << part[1]
      when :string_embexpr
        out << SENTINEL if embexpr_var(part) == name_local
      end
    end
    out
  end

  def first_string_literal(args)
    found = nil
    visit = lambda do |n|
      return if found || !n.is_a?(Array)
      if n[0] == :string_literal
        found = n
        return
      end
      n.each { |c| visit.call(c) if c.is_a?(Array) }
    end
    visit.call(args)
    found
  end

  # The recorded pure-symbol-array members of a constant.
  def resolve_const_symbol_array(name)
    resolve_const_members(name, @const_symbol_arrays)
  end

  # The recorded symbol keys of a Hash constant.
  def resolve_const_symbol_hash_keys(name)
    resolve_const_members(name, @const_symbol_hash_keys)
  end

  # Resolve a constant name (`Relation::MULTI_VALUE_METHODS` or a bare `CONST`)
  # to its recorded members in `store` (which spans files) by matching the
  # container path against stored FQNs. A leading `::` forces an absolute
  # lookup: the container is anchored to the top level (`fqn == container`, or
  # the empty top level for `::CONST`) and the relative `end_with?` suffix match
  # is skipped, honouring Ruby's rule that `::Foo::KEYS` binds to top-level
  # `Foo`, never a nested `X::Foo`.
  def resolve_const_members(name, store)
    return nil unless name
    absolute = name.start_with?("::")
    name = name[2..-1] if absolute
    parts = name.split("::")
    const = parts.last
    container = parts[0...-1].join("::")
    if !absolute && container.empty?
      scope = current_fqn.to_s.split("::")
      loop do
        found = store.dig(scope.join("::"), const)
        return found if found
        break if scope.empty?
        scope.pop
      end
    end
    store.each do |fqn, consts|
      next unless consts.key?(const)
      if absolute
        next unless container.empty? ? fqn.empty? : fqn == container
      else
        next unless container.empty? || fqn == container || fqn.end_with?("::#{container}")
      end
      return consts[const]
    end
    nil
  end

  # Positional arg list with `arg_paren`/`args_add_block` wrappers peeled off.
  # Returns either the raw Array of arg nodes or an `[:args_add_star, …]` node.
  def positional_arg_list(args)
    node = args
    node = node[1] if node.is_a?(Array) && node[0] == :arg_paren
    node = node[1] if node.is_a?(Array) && node[0] == :args_add_block
    node
  end

  # Symbol args appearing BEFORE the first options hash. `class_attribute :foo,
  # default: :bar` must yield only `[:foo]`, not the `:bar` default value.
  def leading_symbol_args(args)
    list = positional_arg_list(args)
    return [] unless list.is_a?(Array)
    names = []
    list.each do |el|
      break if el.is_a?(Array) && el[0] == :bare_assoc_hash
      next unless el.is_a?(Array) && [:symbol_literal, :dyna_symbol].include?(el[0])
      nm = symbol_name(el)
      names << nm if nm
    end
    names
  end

  def assoc_has_key?(hash_node, label)
    assocs = hash_node[1]
    return false unless assocs.is_a?(Array)
    assocs.any? do |a|
      a.is_a?(Array) && a[0] == :assoc_new &&
        a[1].is_a?(Array) && a[1][0] == :@label && a[1][1] == label
    end
  end

  # ---- Dependency detection ----

  def detect_deps(body_node)
    deps = []
    dep_refs = {}

    DEPENDENCY_PATTERNS.each do |dep_name, patterns|
      refs = []
      collect_dep_refs(body_node, patterns[:constants], patterns[:identifiers], refs)
      unless refs.empty?
        deps << dep_name
        dep_refs[dep_name] = refs.uniq
      end
    end

    { deps: deps, depRefs: dep_refs }
  end

  # `raise Foo.new(msg)` and `raise Foo, msg` are the same raise written two
  # ways, and the port spells BOTH `throw new Foo(msg)` — so the `new` is a
  # position the two spellings disagree on. Evaluation order puts the
  # argument's `new` immediately before the `raise` that consumes it, which is
  # exactly this occurrence; drop it, as extract-ts-api.ts#isThrownConstruction
  # drops the TS half. Any OTHER `new` in the body still counts, and the two
  # extractors have to agree here or a raise pins `new` at the front of one
  # sequence and nowhere in the other.
  def drop_raised_new(calls)
    calls.each_with_index.reject { |name, i| name == "new" && calls[i + 1] == "raise" }
         .map(&:first)
  end

  # `/…(?<name>…)/ =~ expr` ASSIGNS each named capture to a local variable, and
  # only in that order — a regexp literal on the LEFT (ruby/re.c, documented at
  # doc/regexp.rdoc "Named Captures"). Ripper does not track that binding, so a
  # later bare `size` parses as a `:vcall` and would read as a receiverless
  # call, manufacturing a call-set row no faithful port can ever satisfy: the
  # port of a capture local IS a local
  # (activerecord/lib/active_record/connection_adapters/mysql/schema_dumper.rb:13-14).
  #
  # Recorded as the walk REACHES the `=~`, never precomputed over the body: the
  # binding only reaches the rest of the method, so a bare `size` written BEFORE
  # it is still the receiverless call Ripper parsed.
  def note_capture_locals(node)
    return unless node[0] == :binary && node[2] == :=~ && node[1].is_a?(Array) &&
                  node[1][0] == :regexp_literal

    regexp_literal_source(node[1]).scan(/\(\?<([a-zA-Z_]\w*)>/) { |(name)| @capture_locals << name }
  end

  # The static text of a `:regexp_literal` — interpolated parts carry no
  # capture name we could read, so they are simply skipped.
  def regexp_literal_source(node)
    parts = node[1]
    return "" unless parts.is_a?(Array)

    parts.filter_map { |part| part[1] if part.is_a?(Array) && part[0] == :@tstring_content }
         .join
  end

  def with_capture_locals
    outer = @capture_locals
    @capture_locals = Set.new
    yield
  ensure
    @capture_locals = outer
  end

  # A bare `:vcall` naming a capture local is a variable READ, not a call.
  def capture_local?(name)
    @capture_locals.include?(name)
  end

  # Returns [calls, weak_calls, call_receivers]: the de-duplicated call names,
  # the subset whose EVERY occurrence had an inert receiver (see
  # walk_for_calls), and the receiver kinds each name's sites had (RFC 0129,
  # see receiver_kind).
  def collect_method_calls(body_node, params_node = nil)
    calls = []
    weak = []
    receivers = {}
    receiver_names = {}
    string_evals = []
    with_capture_locals do
      with_call_receivers(body_node, params_node) do
        walk_for_calls(body_node, calls, weak)
        calls = drop_raised_new(calls)
        receivers = call_receiver_kinds(calls.uniq)
        receiver_names = @call_receiver_names.transform_values { |names| names.to_a.sort }
        string_evals = @string_eval_calls.to_a.sort
      end
    end
    total = calls.tally
    weak_calls = weak.tally.select { |name, n| total[name] == n }.keys
    [calls.uniq, weak_calls, receivers, receiver_names, string_evals]
  end

  def method_tail_statements(body_node)
    Set.new.compare_by_identity.tap { |found| void_block_tail(body_node, found) }
  end

  def with_call_receivers(body_node, params_node)
    outer_receivers = @call_receivers
    outer_receiver_names = @call_receiver_names
    outer_string_evals = @string_eval_calls
    outer_hash_locals = @hash_locals
    outer_void_statements = @void_statements
    outer_tail_statements = @method_tail_statements
    @void_statements = void_statements(body_node)
    @method_tail_statements = method_tail_statements(body_node)
    @call_receivers = {}
    @call_receiver_names = {}
    @string_eval_calls = Set.new
    @hash_locals = hash_typed_locals(body_node, params_node)
    yield
  ensure
    @call_receivers = outer_receivers
    @call_receiver_names = outer_receiver_names
    @string_eval_calls = outer_string_evals
    @hash_locals = outer_hash_locals
    @void_statements = outer_void_statements
    @method_tail_statements = outer_tail_statements
  end

  # call name => its sites' receiver kinds, SORTED. A name whose every
  # occurrence was an unqualified (implicit-self) call is omitted — that is most
  # of them, and the field exists to say what a QUALIFIED receiver was — but a
  # name called both ways still records `self` beside the other kinds, so a
  # consumer keying on the kind set sees every occurrence or none, the same
  # all-sites discipline `weak_calls` has.
  def call_receiver_kinds(names)
    kinds = {}
    names.each do |name|
      seen = @call_receivers[name]
      next if seen.nil? || seen == Set["self"]

      kinds[name] = seen.to_a.sort
    end
    kinds
  end

  # The coarse receiver kind of one call SITE (RFC 0129). `calls` records names
  # alone, so `options.fetch` (a Hash) and `cache.fetch`
  # (`ActiveSupport::Cache::Store`) are one call to every consumer; the kind is
  # what lets the ruby-compat table admit a row keyed `Hash#fetch` without
  # crediting the Rails one. Every shape but one is Ripper PROVING a class —
  # a literal, a local hash_typed_locals proved, or a chain whose OWN return is
  # fixed by a core method's contract (chain_receiver_kind) — and everything
  # else is recorded by shape (`local`, `ivar`, `const`, `expr`), never guessed
  # at, so a row keyed `hash`/`array` can only ever match that class.
  # `(+"lit").m` calls `m` on the literal, unfrozen (rb_str_uplus,
  # vendor/ruby/v3.3.11/string.c:3027), so the receiver is the literal. An
  # ARGUMENT `+""` is a buffer the callee writes into, and stays a unary.
  def unfrozen_literal_receiver(recv)
    return recv unless recv.is_a?(Array)

    inner = recv[0] == :paren && recv[1].is_a?(Array) && recv[1].length == 1 ? recv[1][0] : recv
    inner.is_a?(Array) && inner[0] == :unary && inner[1] == :+@ &&
      inner[2].is_a?(Array) && inner[2][0] == :string_literal ? inner[2] : recv
  end

  def receiver_kind(recv)
    recv = unfrozen_literal_receiver(recv)
    return self_receiver_kind if recv.nil?
    return "expr" unless recv.is_a?(Array)

    case recv[0]
    when :hash, :bare_assoc_hash then "hash"
    when :array then "array"
    when :string_literal then "string"
    when :symbol_literal, :dyna_symbol then "symbol"
    when :regexp_literal then "regexp"
    when :@int, :@float then "numeric"
    when :var_ref then var_ref_receiver_kind(recv[1])
    when :const_path_ref, :top_const_ref then "const"
    when :call, :method_add_arg then chain_receiver_kind(recv)
    else "expr"
    end
  end

  # The calls whose non-`array` receivers `callReceiverNames` records, read by
  # compare.ts's native-form credits: the `.length` read for `size` / `length`,
  # the direct invocation of a Proc-valued receiver for `call`, and the native
  # Hash forms (`in`, `delete`, `Object.assign`, a spread, an `Object.entries`
  # loop) for the Hash calls each one ports.
  RECEIVER_NAMED_CALLS = %w[
    size length call key? has_key? include? member? delete merge! update merge each_pair fetch
  ].freeze

  # The Hash calls whose block arm no native form ports: the miss block of
  # `delete` and the conflict block of `merge` / `merge!` / `update`. A site
  # passing one, literal or `&blk`, records its receiver as unnamed, so no form
  # credits it. Neither does a `delete` whose removed value is used: JS
  # `delete` answers a boolean. `fetch` keeps only its two-argument arm
  # (`vendor/ruby/v3.3.11/hash.c:2176`): the KeyError arm and the miss block
  # have no native form.
  BLOCK_ARM_HASH_CALLS = %w[delete merge merge! update fetch].freeze

  FORM_ARMS = {
    "uniq" => ->(has_block, _args) { !has_block },
    "count" => ->(has_block, _args) { has_block },
    "round" => ->(_has_block, args) { args.all? { |arg| arg.nil? || arg == [:arg_paren, nil] } }
  }.freeze

  def form_arm?(name, has_block, args)
    return string_literal_arg?(args) if name == "chomp"

    arm = FORM_ARMS[name]
    arm.nil? || arm.call(has_block, args)
  end

  def block_pass?(args)
    args.any? do |arg|
      arg = arg[1] if arg.is_a?(Array) && arg[0] == :arg_paren
      arg.is_a?(Array) && arg[0] == :args_add_block && arg[2]
    end
  end

  # Ripper node kind => the slot holding its statement list.
  STATEMENT_SLOTS = {
    bodystmt: 1, if: 2, elsif: 2, unless: 2, else: 1, while: 2, until: 2,
    when: 2, ensure: 1, rescue: 3, brace_block: 2, for: 3
  }.freeze

  # Modifier node kind => the slot holding the one statement it wraps.
  MODIFIER_SLOTS = { if_mod: 2, unless_mod: 2, while_mod: 2, until_mod: 2, rescue_mod: 1 }.freeze

  # The statements whose value nothing reads: every statement of a list but
  # its last, which may be the value of the method, block or branch, and the
  # statement a void modifier wraps (`options.delete(:k) if cond`).
  def void_statements(node, found = Set.new.compare_by_identity)
    return found unless node.is_a?(Array)

    slot = node[0].is_a?(Symbol) && STATEMENT_SLOTS[node[0]]
    stmts = slot && node[slot]
    if stmts.is_a?(Array) && stmts[0].is_a?(Array)
      stmts[0...-1].each do |stmt|
        void_block_tail([:bodystmt, [stmt]], found)
        found << stmt
        found << stmt while stmt.is_a?(Array) && (stmt = stmt[MODIFIER_SLOTS[stmt[0]] || stmt.length])
      end
    end
    void_block_tail(node[2], found) if node[0] == :method_add_block && value_discarding_iterator?(node[1])
    node.each { |child| void_statements(child, found) }
    found
  end

  # The iterators that return their receiver whatever the block answers
  # (`rb_ary_each`, `rb_hash_each_pair`, `enum_each_with_index`, `int_dotimes`),
  # so the block's last statement is one whose value nothing reads. Matched by
  # name on an explicit receiver: a receiverless `each { }` is the class's own
  # `each`, which may read the block's value, and is left as it was.
  VALUE_DISCARDING_ITERATORS = %w[each each_pair each_key each_value each_with_index times].freeze

  def value_discarding_iterator?(call)
    call = call[1] if call.is_a?(Array) && call[0] == :method_add_arg
    call.is_a?(Array) && call[0] == :call && VALUE_DISCARDING_ITERATORS.include?(ident_name(call[3]))
  end

  # Node kind => the slot holding the next arm of its chain.
  ARM_CHAIN_SLOTS = { if: 3, unless: 3, elsif: 3, when: 3 }.freeze

  # Marks the last statement of a block or of a branch, the statement a
  # modifier on it wraps, and where it is an `if` / `unless` / `case` /
  # `begin`, the last statement of each arm.
  def void_block_tail(node, found)
    return unless node.is_a?(Array)

    node = node[2] if node[0] == :do_block
    stmts = node[STATEMENT_SLOTS[node[0]] || node.length]
    tail = stmts.is_a?(Array) && stmts.last
    if tail.is_a?(Array)
      stmt = tail
      found << stmt
      found << stmt while stmt.is_a?(Array) && (stmt = stmt[MODIFIER_SLOTS[stmt[0]] || stmt.length])
      void_block_tail(tail, found) if ARM_CHAIN_SLOTS.key?(tail[0])
      void_block_tail(tail[2], found) if tail[0] == :case
      void_block_tail(tail[1], found) if tail[0] == :begin
    end
    void_block_tail(node[ARM_CHAIN_SLOTS[node[0]] || node.length], found)
  end

  # `module_eval` / `class_eval` given a String (`module_eval <<-RUBY … RUBY`,
  # relation/delegation.rb:79-83): Ripper never parses the string, so the calls
  # in it have no position in this body's stream. Recorded as `stringEvalCalls`
  # for compare.ts#reorderedCalls; the block form is parsed like any block.
  STRING_EVAL_CALLS = %w[module_eval class_eval].freeze

  # A bare `module_eval <<'X' … X` whose String has no interpolation (racc's
  # generated parsers, i18n/gettext/po_parser.rb:23-110) defines its `def`s on
  # the enclosing class exactly as written, so the String is re-parsed and
  # walked in place, padded so each `def` keeps its line in the file.
  def walk_literal_string_eval(cmd_name, args)
    return false unless STRING_EVAL_CALLS.include?(cmd_name)
    list = args.is_a?(Array) && args[0] == :args_add_block ? args[1] : args
    lit = list.is_a?(Array) && list[0]
    return false unless lit.is_a?(Array) && lit[0] == :string_literal
    parts = lit[1].is_a?(Array) && lit[1][0] == :string_content ? lit[1][1..] : nil
    return false unless parts && !parts.empty? && parts.all? { |p| p.is_a?(Array) && p[0] == :@tstring_content }
    source = parts.map { |p| p[1] }.join
    sexp = Ripper.sexp(("\n" * (parts[0][2][0] - 1)) + source)
    return false unless sexp
    walk(sexp[1])
    true
  end

  def string_literal_arg?(args)
    return false unless args.is_a?(Array)
    return true if %i[string_literal xstring_literal].include?(args[0])
    return false if args[0].is_a?(Symbol) && !%i[arg_paren args_add_block args_add].include?(args[0])

    args.any? { |child| child.is_a?(Array) && string_literal_arg?(child) }
  end

  # The name a receiver ENDS in — a local or reader (`cursor`, `predicates`), the
  # method of a call chain (`result.columns` → `columns`,
  # `c.select_rows(…)` → `select_rows`, `Array.wrap(ids)` → `wrap`), an ivar
  # (`@stack`), a constant or the last segment of a constant path
  # (`ActiveRecord::ConnectionHandling::DEFAULT_ENV` → `DEFAULT_ENV`), or the
  # Symbol key of an index read (`options[:on_skip]` → `on_skip`) — or nil for
  # any other shape. A parenthesised `a || b` names both operands, joined by
  # `|` (`(callable || block)` → `callable|block`), and is nil when either
  # operand has no name.
  def receiver_tail_name(recv)
    return nil unless recv.is_a?(Array)

    case recv[0]
    when :var_ref, :vcall
      inner = recv[1]
      inner.is_a?(Array) && %i[@ident @ivar @cvar @const].include?(inner[0]) ? inner[1] : nil
    when :const_path_ref then const_name(recv[2])
    when :top_const_ref then const_name(recv[1])
    when :aref then symbol_key_name(recv[2])
    when :opassign
      target = recv[1]
      target.is_a?(Array) && target[0] == :aref_field && recv[2] == [:@op, "||=", recv[2][2]] ? receiver_tail_name(target[1]) : nil
    when :paren
      stmts = recv[1]
      stmts.is_a?(Array) && stmts.length == 1 ? or_operand_names(stmts[0]) : nil
    when :call then recv[3].is_a?(Array) ? ident_name(recv[3]) : nil
    when :method_add_arg
      callee = recv[1]
      return nil unless callee.is_a?(Array)

      case callee[0]
      when :fcall then ident_name(callee[1])
      when :call then callee[3].is_a?(Array) ? ident_name(callee[3]) : nil
      end
    end
  end

  def or_operand_names(node)
    return receiver_tail_name(node) unless node.is_a?(Array) && node[0] == :binary && node[2] == :"||"
    return or_operand_names(node[1]) if empty_hash_literal?(node[3])

    names = [or_operand_names(node[1]), or_operand_names(node[3])]
    names.all? ? names.join("|") : nil
  end

  def empty_hash_literal?(node)
    node.is_a?(Array) && node[0] == :hash && node[1].nil?
  end

  # The receiver name a `merge` spread credits against: `receiver_tail_name`,
  # plus `super` (`super.merge(...)`, `locking/optimistic.rb:151`) and the
  # leftmost receiver of a chained `merge`, which a port flattens into one
  # literal (`as_options(polymorphic).merge(conditional_options).merge(...)`,
  # `connection_adapters/abstract/schema_definitions.rb:259`, is
  # `{ ...this.asOptions(this.polymorphic), ...this.conditionalOptions(), ... }`).
  # A `(x || {})` operand names `x` alone (`persistence.rb:746`), and
  # `Hash[pairs]` (`rb_hash_s_create`, `vendor/ruby/v3.3.11/hash.c:1843`) names
  # `from_entries`, its `Object.fromEntries(pairs)` port (`routing/mapper.rb:153-155`).
  def merge_receiver_name(recv)
    return "super" if recv.is_a?(Array) && %i[zsuper super].include?(recv[0])
    return "from_entries" if recv.is_a?(Array) && recv[0] == :aref && const_name(recv[1]) == "Hash"

    if recv.is_a?(Array) && recv[0] == :method_add_arg && recv[1].is_a?(Array) &&
       recv[1][0] == :call && ident_name(recv[1][3]) == "merge"
      return merge_receiver_name(recv[1][1])
    end

    receiver_tail_name(recv)
  end

  def symbol_key_name(args)
    return nil unless args.is_a?(Array) && args[0] == :args_add_block

    keys = args[1]
    return nil unless keys.is_a?(Array) && keys.length == 1

    key = keys[0]
    return nil unless key.is_a?(Array) && key[0] == :symbol_literal && key[1].is_a?(Array)

    ident_name(key[1][1])
  end

  # Core Ruby methods whose return is Array UNCONDITIONALLY, regardless of
  # what receiver_kind can prove about their OWN receiver — `String#split`,
  # `String#scan` (`vendor/ruby/v3.3.11/string.c`), `Array#zip` / `Enumerable#zip`
  # (`rb_ary_zip`, `vendor/ruby/v3.3.11/array.c:4422`; a block makes it answer `nil`,
  # but a block wraps the call, so a chained `.zip(y)` node has none) and
  # `Array#sort` / `Enumerable#sort` (`rb_ary_sort`, `array.c:3473`). Deliberately
  # tiny and hand-picked: each name's return type is fixed by the method's
  # contract, never by an argument or a subclass override in any file this
  # extractor has seen (no vendored gem defines `zip` or `sort`).
  CORE_ARRAY_RETURNING_CHAIN_METHODS = %w[split scan zip sort].freeze

  ARRAY_RETURNING_CLASS_METHODS = %w[descendants].freeze

  # Hash core methods whose return is Array WHEN the receiver is already
  # proven `hash` — `Hash#keys`, `Hash#values` (`vendor/ruby/v3.3.11/hash.c`). Unlike
  # {@link CORE_ARRAY_RETURNING_CHAIN_METHODS} these need their OWN receiver
  # proven first: `x.keys` is `Hash#keys` only when `x` is.
  HASH_TO_ARRAY_CHAIN_METHODS = %w[keys values].freeze

  # `receiver_kind`'s ONE step of chain-root typing: `shards.keys.first`'s
  # `.first` receiver is `shards.keys`, itself a `:call` node — Ripper proves
  # no CLASS for a call's own return, so this is proof by method NAME instead
  # of by a literal or a traced assignment, the one place in this file that is
  # true. It is restricted to a small, audited set of Ruby core methods with a
  # return type fixed by their contract (never a Rails method, never anything
  # this extractor cannot see every definition of).
  #
  # `CORE_ARRAY_RETURNING_CHAIN_METHODS` needs nothing about the chain's OWN
  # receiver — `String#split`/`#scan` return Array regardless — so chaining
  # deeper under it (`x.split(",").split(".").first`) still proves `array` at
  # every level; there is nothing further to disprove.
  #
  # `HASH_TO_ARRAY_CHAIN_METHODS` is different: `x.keys` is `Hash#keys` only
  # when `x` IS a Hash, so it stacks on the EXISTING literal/local proof for
  # the Hash case (`hash_receiver_kind_no_chain?`) rather than recursing back
  # into `chain_receiver_kind` — `shards.keys` is proven `array` because
  # `shards` is already proven `hash` (`hash_typed_locals`'s kwarg-default
  # rule) DIRECTLY, not through another chain hop. One hop only:
  # `shards.keys.values.first` does not chase `shards.keys`'s own kind back
  # through this same function, so `.values`'s receiver reads `expr`.
  def chain_receiver_kind(recv)
    return "array" if kernel_array_call?(recv)

    call_node = recv[0] == :method_add_arg ? recv[1] : recv
    return "expr" unless call_node.is_a?(Array) && call_node[0] == :call

    name = ident_name(call_node[3])
    return "expr" if name.nil?
    return "class" if name == "class"
    return "array" if CORE_ARRAY_RETURNING_CHAIN_METHODS.include?(name) || ARRAY_RETURNING_CLASS_METHODS.include?(name)
    return "array" if HASH_TO_ARRAY_CHAIN_METHODS.include?(name) && hash_receiver_kind_no_chain?(call_node[1])

    "expr"
  end

  # The Hash half of `receiver_kind`'s BASE cases only — a literal or a proven
  # local/ivar/const — deliberately excluding `chain_receiver_kind` itself, so
  # `HASH_TO_ARRAY_CHAIN_METHODS` cannot recurse into an unbounded chain of
  # guesses; see the "one hop only" note above.
  def hash_receiver_kind_no_chain?(recv)
    return false unless recv.is_a?(Array)

    case recv[0]
    when :hash, :bare_assoc_hash then true
    when :var_ref then var_ref_receiver_kind(recv[1]) == "hash"
    else false
    end
  end

  # The `:var_ref` half of receiver_kind. Ripper emits `:@ident` under a
  # `:var_ref` only for an in-scope LOCAL — a bare method call on self is a
  # `:vcall`, which receiver_kind leaves an `expr` — so the name spaces below
  # cannot collide. Same discriminator inert_receiver? reads.
  def var_ref_receiver_kind(inner)
    return "expr" unless inner.is_a?(Array)

    case inner[0]
    when :@ident then @hash_locals.include?(inner[1]) ? "hash" : "local"
    when :@ivar
      key = [@namespace_stack.join("::"), inner[1]]
      ivar_receiver_kind(@in_sclass || @in_defs ? key + [:singleton] : key)
    when :@const then hash_constant?(inner[1]) ? "hash" : "const"
    when :@kw then inner[1] == "self" ? self_receiver_kind : "expr"
    else "expr"
    end
  end

  def ivar_receiver_kind(key)
    return "hash" if @hash_ivars.include?(key)
    return "array" if @array_ivars.include?(key)

    "ivar"
  end

  def kernel_array_call?(node)
    return false unless node.is_a?(Array) && node[0] == :method_add_arg

    fcall = node[1]
    fcall.is_a?(Array) && fcall[0] == :fcall && fcall[1].is_a?(Array) &&
      fcall[1][0] == :@const && fcall[1][1] == "Array"
  end

  # An implicit (or explicit `self`) receiver inside a `core_ext` file that
  # reopens `Hash` IS a Hash — `core_ext_file?` is the same fact the weak-call
  # verdict reads (core_receiver_call?), and the namespace stack proves WHICH
  # class the file reopens, so a `core_ext` file for another class is
  # unaffected and keeps `self`.
  def self_receiver_kind
    core_ext_file? && @namespace_stack.last == "Hash" ? "hash" : "self"
  end

  # A constant THIS FILE assigns a hash literal — `MIME_TYPES` (rack/mime.rb:8),
  # `STATUS_CODES` (rack/utils.rb) — so `MIME_TYPES.fetch(ext)` is provably
  # `Hash#fetch`. A constant declared elsewhere is not proven and stays `const`.
  def hash_constant?(name)
    (@file_hash_constants[@current_file] || Set.new).include?(name)
  end

  # The body's locals that are provably a Hash: a `**opts` parameter, an
  # optional parameter defaulting to a hash literal (`def initialize(options =
  # {})`), and a local whose EVERY assignment in the body is a hash literal.
  # One assignment of anything else disqualifies the name, which is what keeps
  # `hash` a proof rather than a guess — an `options = other_thing` reassignment
  # leaves the local a plain `local`.
  def hash_typed_locals(body_node, params_node)
    assigned = {}
    hash_param_names(params_node).each { |name| assigned[name] = true }
    note_hash_assignments(body_node, assigned)
    assigned.select { |_name, hashy| hashy }.keys.to_set
  end

  # `**opts`, `options = {}` and `b: {}` — the parameter shapes whose value IS a
  # Hash on entry. A `*args` rest is an Array and a required parameter is
  # anything.
  def hash_param_names(params_node)
    return [] unless params_node.is_a?(Array) && params_node[0] == :params

    _, _required, optional, _rest, _post, keywords, keyword_rest, _block = params_node
    names = (optional || []).filter_map do |p|
      ident_name(p[0]) if p.is_a?(Array) && p[1].is_a?(Array) && p[1][0] == :hash
    end
    names.concat((keywords || []).filter_map { |kw|
      ident_name(kw[0])&.chomp(":") if kw.is_a?(Array) && kw[1].is_a?(Array) && kw[1][0] == :hash
    })
    names << ident_name(keyword_rest) if keyword_rest && keyword_rest != 0
    names.compact
  end

  # Every `x = …` / `x ||= …` in the body, recording whether the value is a hash
  # literal. A `:massign` target is recorded UNKNOWN rather than skipped: its
  # value is one element of an unwalked right-hand side.
  def note_hash_assignments(node, assigned)
    return unless node.is_a?(Array)

    case node[0]
    when :assign, :opassign
      name = assign_target_local(node[1])
      value = node[2]
      hashy = value.is_a?(Array) && %i[hash bare_assoc_hash].include?(value[0])
      assigned[name] = (assigned.fetch(name, true) && hashy) if name
    when :massign
      each_massign_target(node[1]) { |name| assigned[name] = false }
    end
    node.each { |child| note_hash_assignments(child, assigned) if child.is_a?(Array) }
  end

  # The file's ivars whose class is provable, keyed `[owner, name]` by the
  # lexical class/module that assigns them, valued `"hash"`, `"array"` or nil.
  # An ivar is `"hash"` when every `@x = …` in that owner assigns a Hash literal
  # (`@cascade_for = {}`, `rack/cascade.rb:25`) or a `to_hash` call, whose
  # result Ruby's implicit-conversion contract requires to be a Hash —
  # `@row = fixture.to_hash` (`fixture_set/table_row.rb:69`). It is
  # `"array"` when every one assigns an Array literal or a `Kernel#Array` call
  # (`rb_f_array`, `vendor/ruby/v3.3.11/object.c:3825`, always an Array) —
  # `@stack = []` (`abstract/transaction.rb:499`), `@queue = []`
  # (`connection_pool/queue.rb:17`). Anything else that may write the ivar
  # leaves it an `ivar`, which is what keeps an `@records` / `@target` a
  # Relation or association may be assigned to unproven: an `@x ||= …` (it keeps
  # whatever truthy value `@x` already held), a multiple-assignment target, an
  # assignment in the class body itself (a class-level ivar) or inside
  # `class << self` / a `def self.`, an `attr_writer` / `attr_accessor` for the
  # name, an `instance_variable_set` of it (of every ivar in the file, when the
  # name is not a literal), any assignment of another kind in the same owner,
  # and one of another kind to the same name in any other class or module of
  # the file (a subclass or mixin writing the parent's ivar). An ivar of the
  # same name in another class of the file is not proven by it.
  def typed_ivars(node, owner = [], assigned = {}, scope = :body)
    return assigned unless node.is_a?(Array)

    case node[0]
    when :class, :module
      name = const_name(node[1])
      body = node[0] == :class ? node[3] : node[2]
      typed_ivars(body, owner + [name], assigned) if name
      return assigned
    when :sclass, :defs
      node.each { |child| typed_ivars(child, owner, assigned, :singleton) if child.is_a?(Array) }
      return assigned
    when :def
      scope = :instance unless scope == :singleton
    when :assign, :opassign
      key = ivar_target_key(node[1], owner)
      if key
        kind = node[0] == :assign && scope == :instance ? assigned_ivar_kind(node[2]) : nil
        assigned[key] = assigned.key?(key) && assigned[key] != kind ? nil : kind
        unless scope == :instance
          skey = key + [:singleton]
          skind = node[0] == :assign ? assigned_ivar_kind(node[2]) : nil
          assigned[skey] = assigned.key?(skey) && assigned[skey] != skind ? nil : skind
        end
      end
    when :massign
      each_massign_ivar(node[1]) do |name|
        assigned[[owner.join("::"), name]] = nil
        assigned[[owner.join("::"), name, :singleton]] = nil unless scope == :instance
      end
    when :command, :command_call, :method_add_arg
      external_ivar_writes(node).each do |name|
        assigned[[owner.join("::"), name]] = nil
        assigned[[owner.join("::"), name, :singleton]] = nil unless scope == :instance
      end
    end
    node.each { |child| typed_ivars(child, owner, assigned, scope) if child.is_a?(Array) }
    assigned
  end

  IVAR_WRITER_MACROS = %w[attr_writer attr_accessor].freeze

  def external_ivar_writes(node)
    callee = %i[command command_call].include?(node[0]) ? node : node[1]
    return [] unless callee.is_a?(Array)

    name = case callee[0]
           when :command, :fcall then ident_name(callee[1])
           when :call, :command_call then callee[3].is_a?(Array) ? ident_name(callee[3]) : nil
           end
    args = node[0] == :command_call ? node[4] : node[2]
    return extract_symbol_args(args).map { |attr| "@#{attr}" } if IVAR_WRITER_MACROS.include?(name)
    return [] unless name == "instance_variable_set"

    first = first_call_arg(args)
    ivar = first.is_a?(Array) && first[0] == :symbol_literal && first[1].is_a?(Array) && first[1][1]
    ivar.is_a?(Array) && ivar[0] == :@ivar ? [ivar[1]] : ["*"]
  end

  def first_call_arg(args)
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
    args.is_a?(Array) ? args[0] : nil
  end

  def ivar_target_key(target, owner)
    return nil unless target.is_a?(Array) && target[0] == :var_field
    return nil unless target[1].is_a?(Array) && target[1][0] == :@ivar

    [owner.join("::"), target[1][1]]
  end

  def assigned_ivar_kind(value)
    return nil unless value.is_a?(Array)
    return "hash" if LITERAL_HASH_NODES.include?(value[0])
    return "hash" if value[0] == :call && ident_name(value[3]) == "to_hash"
    return "array" if value[0] == :array || kernel_array_call?(value)

    nil
  end

  def each_massign_ivar(targets, &block)
    return unless targets.is_a?(Array)
    return block.call(targets[1][1]) if targets[0] == :var_field && targets[1].is_a?(Array) && targets[1][0] == :@ivar

    targets.each { |child| each_massign_ivar(child, &block) if child.is_a?(Array) }
  end

  # The local a `:var_field` assignment target names, or nil for an ivar,
  # constant, index or attribute target — none of which is a local at all.
  def assign_target_local(target)
    return nil unless target.is_a?(Array) && target[0] == :var_field

    inner = target[1]
    inner[1] if inner.is_a?(Array) && inner[0] == :@ident
  end

  def each_massign_target(targets, &block)
    return unless targets.is_a?(Array)

    name = assign_target_local(targets)
    return block.call(name) if name

    targets.each { |child| each_massign_target(child, &block) if child.is_a?(Array) }
  end

  # Every syntactic call site in the body, in source order, with its argument
  # descriptors (RFC 0025 §1). Kept beside collect_method_calls rather than
  # folded into it: `calls` is a de-duplicated NAME set, so it drops both the
  # repeats and the zero-argument sites the argument comparator has to see.
  def collect_call_args(body_node, params_node = nil)
    sites = []
    with_capture_locals do
      with_call_receivers(body_node, params_node) { walk_for_call_args(body_node, sites) }
    end
    tested = []
    body_guards = guard_tests(body_node, tested)
    sites.each do |site|
      receiver = site.delete(:recv_node)
      site[:flags] |= ["guarded"] if body_guards || (receiver && tested_before?(receiver, tested))
    end
    sites
  end

  CONDITION_NODES = %i[if elsif unless if_mod unless_mod ifop while until while_mod until_mod].freeze
  NIL_SEXP = [:var_ref, [:@kw, "nil", :_pos]].freeze
  PRESENCE_PREDICATES = %w[nil? present? blank? presence is_a? kind_of? instance_of?].freeze

  def tested_before?(receiver, tested)
    key = strip_sexp_positions(receiver)
    at = first_position(receiver)
    tested.any? { |other, from| other == key && (at.nil? || (from <=> at) <= 0) }
  end

  def first_position(node)
    return nil unless node.is_a?(Array)
    return node if node.length == 2 && node.all?(Integer)

    node.filter_map { |child| first_position(child) }.min
  end

  def guard_tests(node, tested)
    return false unless node.is_a?(Array)

    if CONDITION_NODES.include?(node[0]) || (node[0] == :binary && SKELETON_LOGICAL_OPS.key?(node[2]))
      from = first_position(node)
      tested.concat(tested_receivers(node[1]).map { |key| [key, from] })
    end
    asks = node[0] == :defined || (node[0] == :@ident && node[1] == "respond_to?")
    node.map { |child| guard_tests(child, tested) }.any? || asks
  end

  def tested_receivers(condition)
    return [] unless condition.is_a?(Array)

    case condition[0]
    when :paren then tested_receivers(condition[1].is_a?(Array) && condition[1][0].is_a?(Array) ? condition[1].last : condition[1])
    when :unary then condition[1] == :! || condition[1] == :not ? tested_receivers(condition[2]) : []
    when :binary
      if SKELETON_LOGICAL_OPS.key?(condition[2])
        tested_receivers(condition[1]) + tested_receivers(condition[3])
      elsif %i[== !=].include?(condition[2])
        sides = [condition[1], condition[3]].map { |side| strip_sexp_positions(side) }
        sides.include?(NIL_SEXP) ? sides - [NIL_SEXP] : []
      else
        []
      end
    when :assign
      condition[1][0] == :var_field ? [strip_sexp_positions([:var_ref, condition[1][1]])] : []
    when :method_add_arg then tested_predicate_receiver(condition[1])
    when :call, :command_call then tested_predicate_receiver(condition) + [strip_sexp_positions(condition)]
    else [strip_sexp_positions(condition)]
    end
  end

  def tested_predicate_receiver(call)
    return [] unless %i[call command_call].include?(call[0]) && call[3].is_a?(Array)

    PRESENCE_PREDICATES.include?(ident_name(call[3])) ? [strip_sexp_positions(call[1])] : []
  end

  SKELETON_IF_NODES = %i[if elsif unless if_mod unless_mod ifop when in].freeze
  SKELETON_LOOP_NODES = %i[while until while_mod until_mod for].freeze
  # The skeleton token each short-circuit operator emits — `or` / `and`, never
  # `if`: a short-circuit is not an arm in the sense RFC 0113's clusters use, and
  # the TS side has a `??` with no Ruby operator at all, whose Ruby counterparts
  # (a kwarg default, `fetch(k, default)`, a `&.` chain) emit nothing
  # (extract-ts-api.ts#skeletonLogicalOpToken).
  SKELETON_LOGICAL_OPS = { :"||" => "or", :or => "or", :"&&" => "and", :and => "and" }.freeze
  # The op-assign operators Ripper hands back as the STRING token `"||="` /
  # `"&&="` (`[:@op, "||=", …]`) — not the `:"||"` Symbols above, and carrying
  # the `=`, which is why testing an `:opassign` against SKELETON_LOGICAL_OPS
  # could never pass. `@x ||= y` is a guarded write and its faithful port —
  # `this._x ??= y`, or `if (!this._x) this._x = y` — emits the same
  # short-circuit token on the TS side, so this side has to as well. A
  # non-logical op-assign (`+=`) is not a branch and emits nothing.
  SKELETON_LOGICAL_OP_ASSIGNS = { "||=" => "or", "&&=" => "and" }.freeze

  # `x = find { … } || return`
  # (`activerecord/lib/active_record/relation/merger.rb:103-105`): an `||` whose
  # right side leaves the method, block or loop is `return unless x`, an arm and
  # not a value fallback. Its port is `if (!x) return;`, a JS `||` having no
  # statement for a right side, so it tokens as the `if` that port emits.
  SKELETON_EXIT_NODES = %i[return return0 next break].freeze

  def skeleton_or_exit?(node)
    SKELETON_LOGICAL_OPS[node[2]] == "or" && node[3].is_a?(Array) && SKELETON_EXIT_NODES.include?(node[3][0])
  end

  # The body's ordered control + call skeleton — `if` / `loop` / `try` /
  # `rescue` / `throw`, the `or` / `and` short-circuits,
  # `new:Const` and `ref:<name>` reaches, in source order
  # and WITH duplicates. The TS counterpart is extract-ts-api.ts#extractSkeleton and the
  # vocabulary is deliberately identical; `calls` cannot stand in for it,
  # because `calls.uniq` drops both the repeats and the control flow.
  #
  # Three places where Ripper's shape has to be converged rather than
  # transcribed. `try` tokens on the `:bodystmt`, not on the `:rescue`/`:ensure`
  # clause Ripper hangs off its later slots, or it would land AFTER the
  # protected calls where the TS TryStatement puts it before them. And `raise`
  # tokens as `throw` rather than `ref:raise`, to line up with the port's
  # `throw new X(...)` — a ThrowStatement on the TS side, never a call. And a
  # modifier `rescue` tokens as `try` + `rescue`, which Ripper hangs off
  # `:rescue_mod` rather than a `:bodystmt` (RFC 0113).
  #
  # Arms are counted per CLAUSE, not per statement (RFC 0113): a `case` itself
  # emits nothing and each of its `:when` (or `:in`) clauses emits one `if`, so
  # a six-arm `case` reads as six arms against the six `case` clauses of its
  # `switch` port or the six arms of its `if`/`elsif` chain port; and each
  # `:rescue` clause of a `:bodystmt` emits one `rescue` after that
  # `:bodystmt`'s `try`, against the TS `catch`'s `instanceof` arms. Ripper
  # chains both clause kinds through the clause's own last slot, so the
  # ordinary child descent already visits every one of them exactly once.
  #
  # A `:when` carrying several VALUES is still ONE clause and still one `if`:
  # `when nil, "tiny", "medium", "long"`
  # (`activerecord/.../connection_adapters/mysql/schema_statements.rb:272-274`)
  # is a value list on slot 1, not four clauses, and the shared arm count both
  # extractors emit is the CLAUSE count. Its three faithful TS lowerings agree
  # on that number — consecutive fall-through `case` clauses collapse to one
  # (extract-ts-api.ts#isFallenThroughInto), a `||` chain inside one `if` is one
  # `if` plus `or` short-circuits the arm projection does not read, and an
  # `includes` test is one `if` plus a reach (RFC 0113).
  def collect_method_skeleton(body_node)
    tokens = []
    with_capture_locals { walk_for_skeleton(body_node, tokens) }
    tokens
  end

  def walk_for_skeleton(node, tokens)
    return unless node.is_a?(Array)

    walk_node_for_skeleton(node, tokens)
    source = skeleton_string_eval_source(node)
    tokens.concat(skeleton_string_eval_arms(source)) if source
  end

  SKELETON_STRING_EVAL_ARMS = /\A(?:if|loop|try|rescue|or|and|throw(?::.*)?)\z/.freeze

  def skeleton_string_eval_arms(source)
    sexp = Ripper.sexp(source)
    return [] unless sexp

    arms = []
    with_capture_locals { walk_for_skeleton(sexp, arms) }
    arms.grep(SKELETON_STRING_EVAL_ARMS)
  end

  def skeleton_string_eval_source(node)
    name, args =
      case node[0]
      when :command then [node[1], node[2]]
      when :command_call then [node[3], node[4]]
      when :method_add_arg
        callee = node[1]
        [callee.is_a?(Array) ? { fcall: callee[1], call: callee[3] }[callee[0]] : nil, node[2]]
      end
    return unless name.is_a?(Array) && STRING_EVAL_CALLS.include?(ident_name(name))

    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    first = args[1].first if args.is_a?(Array) && args[0] == :args_add_block && args[1].is_a?(Array)
    return unless first.is_a?(Array) && first[0] == :string_literal && first[1].is_a?(Array)

    parts = first[1].drop(1)
    return if parts.empty? || !parts.all? { |part| part[0] == :@tstring_content }

    parts.map { |part| part[1] }.join
  end

  def walk_node_for_skeleton(node, tokens)
    kind = node[0]
    tokens << "send:setter" if setter_send?(node)
    if SKELETON_IF_NODES.include?(kind)
      tokens << "if"
      tokens << "when:#{node[1].length}" if kind == :when && skeleton_when_list?(node[1])
    elsif SKELETON_LOOP_NODES.include?(kind)
      tokens << "loop"
    elsif kind == :bodystmt && (node[2] || node[4])
      tokens << "try"
    elsif kind == :rescue
      tokens << "rescue"
    elsif kind == :rescue_mod
      # Protected expression BEFORE the `rescue` token, as the `:bodystmt` path
      # gets for free by hanging its `:rescue` clause off a later slot — and as
      # the TS `try { … } catch { … }` port emits, its CatchClause coming after
      # the try block. Ripper hands `:rescue_mod` both halves as slots 1 and 2,
      # so the ordering has to be spelled out here.
      tokens << "try"
      walk_for_skeleton(node[1], tokens)
      tokens << "rescue"
      walk_for_skeleton(node[2], tokens)
      return
    elsif kind == :binary && SKELETON_LOGICAL_OPS.key?(node[2])
      walk_for_skeleton(node[1], tokens)
      tokens << if skeleton_or_exit?(node)
        "if"
      else
        skeleton_string_or_symbol?(node) ? "or:string-symbol" : SKELETON_LOGICAL_OPS[node[2]]
      end
      walk_for_skeleton(node[3], tokens)
      return
    elsif kind == :opassign && SKELETON_LOGICAL_OP_ASSIGNS.key?(op_assign_op(node[2]).to_s)
      tokens << SKELETON_LOGICAL_OP_ASSIGNS[op_assign_op(node[2]).to_s]
    elsif kind == :assign && node[1].is_a?(Array) && node[1][0] == :field &&
          node[1][2].is_a?(Array) && node[1][2][1] == "&."
      tokens << "if"
    elsif kind == :aref
      # Receiver, then the `[]` reach, then the index — as
      # extract-ts-api.ts#extractSkeleton emits an ElementAccessExpression.
      walk_for_skeleton(node[1], tokens)
      tokens << "ref:get"
      walk_for_skeleton(node[2], tokens)
      return
    elsif kind == :method_add_arg && node[1].is_a?(Array) && node[1][0] == :fcall
      # `raise(Foo, "m")` — the parenthesised spelling, whose arguments hang off
      # the `:method_add_arg` rather than off the `:fcall` that names the call.
      # Walked in the same order the bare `:fcall` + generic descent already
      # gives (name, then arguments), so only the raise CLASS is new here.
      skeleton_push_name(tokens, ident_name(node[1][1]), nil, node[2])
      walk_for_skeleton(node[2], tokens)
      return
    elsif %i[fcall vcall command].include?(kind)
      name = ident_name(node[1])
      unless kind == :vcall && capture_local?(name)
        skeleton_push_name(tokens, name, nil, kind == :command ? node[2] : nil)
      end
    elsif %i[call command_call].include?(kind)
      # Receiver before the call it receives, matching
      # extract-ts-api.ts#extractSkeleton; the two orders must agree.
      walk_for_skeleton(node[1], tokens)
      skeleton_push_name(tokens, node[3] ? ident_name(node[3]) : nil, node[1])
      node.drop(4).each { |child| walk_for_skeleton(child, tokens) if child.is_a?(Array) }
      return
    elsif %i[super zsuper].include?(kind)
      tokens << "ref:super"
    end

    node.each { |child| walk_for_skeleton(child, tokens) if child.is_a?(Array) }
    note_capture_locals(node)
  end

  # Does this `:when` test a value LIST — `when Arel::Nodes::Node,
  # Arel::Table, …` (`activerecord/lib/arel/nodes/casted.rb:50`) — rather than
  # one value or a splat? Its `when:N` mark (after the clause's `if`) is what a
  # port's `||` chain of N type tests on one operand is credited against
  # (extract-ts-api.ts#whenListChain); compare.ts#foldSkeletonTokens drops the
  # mark from this stream, since the list emits no `or` of its own.
  def skeleton_when_list?(values)
    values.is_a?(Array) && values.length > 1 && values.all? { |v| v.is_a?(Array) && v[0].is_a?(Symbol) }
  end

  # Is this `||` the String-or-Symbol test `String === x || Symbol === x`
  # (`activerecord/lib/arel/nodes/window.rb:14-28`), on one operand? A Ruby
  # Symbol is a JS string, so its port is the one `typeof x === "string"` and
  # emits no `or`; the `or:string-symbol` mark folds away in
  # compare.ts#foldSkeletonTokens unless the TS stream still shows an `or`.
  def skeleton_string_or_symbol?(node)
    return false unless %i[|| or].include?(node[2])

    tests = [node[1], node[3]].map do |test|
      next nil unless test.is_a?(Array) && test[0] == :binary && test[2] == :===
      const = test[1]
      next nil unless const.is_a?(Array) && %i[var_ref top_const_ref].include?(const[0]) &&
                      const[1][0] == :@const
      [const[1][1], strip_sexp_positions(test[3])]
    end
    return false if tests.include?(nil)

    tests.map(&:first).sort == %w[String Symbol] && tests[0][1] == tests[1][1]
  end

  SETTER_SEND_NAMES = %w[send public_send __send__].freeze

  # Is this node a `send` / `public_send` / `__send__` whose first argument is a
  # string or dstring (or dsym) ending in `=` — a dispatch to a dynamically
  # named SETTER, `public_send("#{name}=", value)` (`persistence.rb:533`)? The
  # faithful port is a computed-member assignment with no callee at all, so the
  # mark is read against the TS body's `assign:computed` token by
  # report-setter-dispatch.ts rather than as a call name.
  def setter_send?(node)
    name, args =
      case node[0]
      when :method_add_arg
        callee = node[1].is_a?(Array) ? node[1] : []
        ident = callee[0] == :fcall ? callee[1] : (callee[0] == :call ? callee[3] : nil)
        [ident.is_a?(Array) ? ident_name(ident) : nil, node[2]]
      when :command then [ident_name(node[1]), node[2]]
      when :command_call then [node[3] ? ident_name(node[3]) : nil, node[4]]
      else [nil, nil]
      end
    return false unless SETTER_SEND_NAMES.include?(name)

    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    return false unless args.is_a?(Array) && args[0] == :args_add_block && args[1].is_a?(Array)

    first = args[1][0]
    return false unless first.is_a?(Array) && %i[string_literal dyna_symbol].include?(first[0])

    last = first[1].is_a?(Array) ? first[1].last : nil
    last.is_a?(Array) && last[0] == :@tstring_content && last[1].end_with?("=")
  end

  # Ripper wraps an op-assign operator in an `:op` node on newer parsers and
  # hands it bare on older ones.
  def op_assign_op(op)
    op.is_a?(Array) ? op[1] : op
  end

  def skeleton_push_name(tokens, name, recv, args = nil)
    return unless name

    if (name == "raise" && kernel_raise?(recv)) || (name == "fail" && recv.nil? && !@defines_fail && !fail_with_symbol?(args))
      const = skeleton_raise_class(args)
      tokens << (const ? "throw:#{const}" : "throw")
      message = raise_message(const, args)
      tokens << message if message
    elsif name == "new"
      const = skeleton_const_name(recv)
      tokens << (const ? "new:#{const}" : "ref:new")
    else
      tokens << "ref:#{name}"
    end
  end

  def kernel_raise?(recv)
    return true if recv.nil?
    return false unless recv.is_a?(Array) && %i[var_ref top_const_ref].include?(recv[0])

    %w[Kernel self].include?(recv[1][1])
  end

  def fail_with_symbol?(args)
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    return false unless args.is_a?(Array) && args[0] == :args_add_block
    first = args[1].is_a?(Array) ? args[1][0] : nil
    symbol_node?(first)
  end

  def symbol_node?(node)
    return false unless node.is_a?(Array)
    return symbol_node?(node[2]) && symbol_node?(node[3]) if node[0] == :ifop

    %i[symbol_literal dyna_symbol].include?(node[0])
  end

  # The class a `raise` names, as its LAST constant segment
  # (`ActiveRecord::RecordNotSaved` -> `RecordNotSaved`), matching how
  # `new:Const` is already spelled. `raise Foo, "m"` and `raise Foo.new("m")`
  # are the same raise written two ways — the pairing `drop_raised_new` already
  # takes for the call set — so BOTH answer `Foo`. A bare `raise`, a
  # `raise "msg"` (RuntimeError) and a `raise e` re-raise name no class and
  # answer nil, leaving the classless `throw` token.
  def skeleton_raise_class(args)
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    return nil unless args.is_a?(Array) && args[0] == :args_add_block
    first = args[1].is_a?(Array) ? args[1][0] : nil
    return nil unless first.is_a?(Array)

    # `raise Foo.new("m")` / `raise Foo.new`: the constant is the receiver of
    # the `new` call, which Ripper wraps in a `:method_add_arg` only when the
    # call carries an argument list.
    first = first[1] if first[0] == :method_add_arg && first[1].is_a?(Array) &&
                        first[1][0] == :call
    first = first[1] if first[0] == :call
    skeleton_const_name(first)
  end

  def raise_message(const, args)
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    list = args.is_a?(Array) && args[0] == :args_add_block ? args[1] : args
    return unless list.is_a?(Array) && list[0].is_a?(Array)

    first, second = list
    unless second
      call = first[0] == :method_add_arg ? first[1] : first
      if const && %i[call command_call].include?(call[0])
        given = call.equal?(first) ? call[4] : first[2]
        given = given[1] if given.is_a?(Array) && given[0] == :arg_paren
        given = given[1] if given.is_a?(Array) && given[0] == :args_add_block
        parts = Array(given).lazy.filter_map { |arg| message_parts(arg) }.first
      else
        const = "RuntimeError"
        parts = message_parts(first)
      end
    end
    parts ||= message_parts(second)
    return unless const && parts

    text = parts.map { |part| part || "\0" }.join
    fragments = text.split("\0", -1).map { |run| run.gsub(/\s+/, " ").strip }
    "msg:#{const}:#{JSON.generate(fragments)}" unless fragments.all?(&:empty?)
  end

  def message_parts(node)
    return unless node.is_a?(Array)

    case node[0]
    when :string_literal
      node[1].drop(1).map { |part| part[0] == :@tstring_content ? unescaped_text(part) : nil }
    when :string_concat then node.drop(1).flat_map { |part| message_parts(part) }
    when :paren then message_parts(node[1].is_a?(Array) && node[1][0].is_a?(Array) ? node[1][0] : node[1])
    when :binary
      sides = [message_parts(node[1]), message_parts(node[3])]
      sides.flat_map { |side| side || [nil] } if node[2] == :+ && sides.any?
    when :call then message_parts(node[1]) if %w[squish strip chomp freeze].include?(ident_name(node[3]))
    end
  end

  def unescaped_text(part)
    text = part[1]
    opener = string_opener_at(part[2]) if text.include?("\\")
    return text.gsub(/\\([\\'])/, '\1') if opener && raw_string_opener?(opener)

    text.gsub(/\\(.)/m) { { "n" => "\n", "t" => "\t", "s" => " ", "e" => "\e", "\n" => "" }.fetch($1, $1) }
  end

  def skeleton_const_name(recv)
    return nil unless recv.is_a?(Array)
    return recv[1][1] if recv[0] == :var_ref && recv[1].is_a?(Array) && recv[1][0] == :@const
    return skeleton_const_name(recv[2]) if recv[0] == :const_path_ref

    recv[0] == :@const ? recv[1] : nil
  end

  # Record a `VALID_OPTIONS`-named symbol array so a later
  # `assert_valid_keys(VALID_OPTIONS)` can expand it. Handles `[...].freeze`.
  # Source-order dependent: a method defined BEFORE the constant won't see it
  # (the AST is walked top-to-bottom). Ruby places class-scope constants above
  # methods by convention, so this only ever causes a silent miss (consistent
  # with the under-approximation the whole option-key heuristic accepts).
  def maybe_record_valid_options(lhs, rhs)
    return unless lhs.is_a?(Array) && lhs[0] == :var_field
    const = lhs[1]
    return unless const.is_a?(Array) && const[0] == :@const
    return unless rhs.is_a?(Array)
    # `*VALID_OPTIONS` (assert_valid_keys expansion) records via a loose
    # symbol traverse; a pure symbol-array constant (e.g. `QUERYING_METHODS`)
    # additionally feeds `delegate(*CONST, to:)` expansion. Limit the general
    # case to pure symbol arrays so a hash/struct constant can't inject
    # phantom delegate targets.
    words = percent_array_members(unwrap_freeze(rhs), %w[w W])
    (@const_word_arrays[current_fqn] ||= {})[const[1]] = words if words
    qsyms = qsymbols_members(unwrap_freeze(rhs))
    unless const[1].include?("VALID_OPTIONS") || qsyms || pure_symbol_array?(unwrap_freeze(rhs))
      return
    end
    syms = qsyms || []
    traverse_for_symbols(rhs, syms) unless qsyms
    return if syms.empty?
    (@const_symbol_arrays[current_fqn] ||= {})[const[1]] = syms
  end

  # `[:a, :b, :c]` (optionally `.freeze`d) with every element a literal symbol.
  # Members of a `%i[...]` literal. Ripper.sexp gives `%i` and `%w` the same
  # `[:array, [[:@tstring_content, …]]]` shape, so the sigil is read back from
  # the source line of the first element.
  def qsymbols_members(node)
    percent_array_members(node, %w[i I])
  end

  def percent_array_members(node, kinds)
    return nil unless node.is_a?(Array) && node[0] == :array
    elems = node[1]
    return nil unless elems.is_a?(Array) && !elems.empty? &&
                      elems.all? { |e| e.is_a?(Array) && e[0] == :@tstring_content }
    line, col = elems[0][2]
    text = @source_lines && @source_lines[line - 1]
    return nil unless text
    pct = text[0...col].rindex("%")
    return nil unless pct && kinds.include?(text[pct + 1])
    elems.map { |e| e[1] }
  end

  def pure_symbol_array?(node)
    return false unless node.is_a?(Array) && node[0] == :array
    elems = node[1]
    return false unless elems.is_a?(Array) && !elems.empty?
    elems.all? { |e| e.is_a?(Array) && [:symbol_literal, :dyna_symbol].include?(e[0]) }
  end

  # Record a constant keyed file → NAME (unwrapping `.freeze`). A non-literal
  # RHS still gets an entry, as {kind: "expr"} — the name is what extra-surface
  # scoring needs, and "expr" is already the uncomparable marker for literals.
  # Whether a Ripper node is the receiver `self`.
  def self_ref?(node)
    node.is_a?(Array) && node[0] == :var_ref && node[1].is_a?(Array) &&
      node[1][0] == :@kw && node[1][1] == "self"
  end

  # `self::OPTION_NAMES = [...]` inside a `Struct.new do ... end` body
  # (connection_adapters/abstract/schema_definitions.rb:79) is a constant
  # assignment like any other — it just reaches Ripper as a `const_path_field`
  # rather than a `var_field`, which used to drop it from the allow-set and
  # leave its faithful TS port scoring as novel surface.
  def record_massign_constants(targets)
    return unless targets.is_a?(Array)
    if targets[0] == :var_field && targets[1].is_a?(Array) && targets[1][0] == :@const
      (@file_constants[@current_file] ||= {})[targets[1][1]] ||= { kind: "expr" }
      return
    end
    targets.each { |child| record_massign_constants(child) if child.is_a?(Array) }
  end

  def maybe_record_constant(lhs, rhs)
    const =
      if lhs.is_a?(Array) && lhs[0] == :var_field
        lhs[1]
      elsif lhs.is_a?(Array) && lhs[0] == :const_path_field && self_ref?(lhs[1])
        lhs[2]
      elsif lhs.is_a?(Array) && lhs[0] == :const_path_field
        lhs[2]
      end
    return unless const.is_a?(Array) && const[0] == :@const
    rhs = unwrap_freeze(rhs)
    maybe_record_collection_constant(const[1], rhs)
    maybe_record_symbol_hash_keys(const[1], rhs)
    record_file_hash_keys(literal_hash_keys(rhs))
    if rhs.is_a?(Array) && %i[var_ref const_path_ref top_const_ref].include?(rhs[0]) &&
       (target = qualified_const_name(rhs))
      (@file_constants[@current_file] ||= {})[const[1]] =
        { kind: "alias", target: target, namespace: current_fqn }
      return
    end
    lit = literal_value(rhs, method(:string_opener_at))
    return if lit.nil?
    (@file_constants[@current_file] ||= {})[const[1]] = lit
  end

  # Record a Hash constant whose keys are all literal symbols, keyed the same
  # way @const_symbol_arrays is, so an `each` loop over it resolves to its keys:
  # `RFC4646_FORMATS.each do |name, format| define_method(name) …`
  # (i18n/locale/tag/rfc4646.rb:32-34) installs one method per key. Kept
  # separate from @const_symbol_arrays so a hash can't inject phantom
  # `delegate(*CONST, to:)` targets.
  def maybe_record_symbol_hash_keys(name, rhs)
    return unless rhs.is_a?(Array) && rhs[0] == :hash
    assocs = rhs[1]
    assocs = assocs[1] if assocs.is_a?(Array) && assocs[0] == :assoclist_from_args
    return unless assocs.is_a?(Array) && !assocs.empty?
    keys = []
    assocs.each do |assoc|
      return unless assoc.is_a?(Array) && assoc[0] == :assoc_new
      key = assoc_symbol_key(assoc[1])
      return unless key
      keys << key
    end
    (@const_symbol_hash_keys[current_fqn] ||= {})[name] = keys
  end

  # Ruby ivars an options hash is conventionally held in, so the Symbol keys
  # read off one are the method's option-key names even though no parameter
  # carries them: `JSONGemEncoder#options` is `@options`, read as
  # `@options.fetch(:escape_html_entities, …)` (json/encoding.rb:62).
  OPTION_IVAR_NAMES = %w[@options @opts].to_set

  def record_file_hash_keys(keys)
    return if keys.nil? || keys.empty?
    (@file_hash_keys[@current_file] ||= Set.new).merge(keys)
  end

  # Hash mutators that ADD keys to their receiver, so the keys of their literal
  # argument are keys of the receiver: `PARSING.update("double" => …,
  # "dateTime" => …)` (active_support/xml_mini.rb:90-93) gives PARSING two names
  # its `PARSING = {...}` assignment (xml_mini.rb:62) never mentions.
  HASH_CONST_UPDATE_METHODS = %w[update merge!].freeze

  # Keys a Hash constant gains AFTER its assignment. Kept lexical, like every
  # other collection-constant read here: the receiver must be a constant THIS
  # file assigns a hash literal to (`hash_constant?`), and a computed key is
  # skipped while its literal siblings still count. An `update` on anything else
  # records nothing, so an unresolvable port stays novel.
  def maybe_record_hash_const_update(node)
    call = node[1]
    return unless call.is_a?(Array) && call[0] == :call
    recv = call[1]
    return unless recv.is_a?(Array) && recv[0] == :var_ref &&
                  recv[1].is_a?(Array) && recv[1][0] == :@const
    return unless hash_constant?(recv[1][1])
    return unless HASH_CONST_UPDATE_METHODS.include?(ident_name(call[3]))
    paren = node[2]
    return unless paren.is_a?(Array) && paren[0] == :arg_paren
    args = paren[1]
    args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
    return unless args.is_a?(Array)
    args.each { |arg| record_file_hash_keys(literal_hash_keys(arg)) }
  end

  # A Hash literal, in either of the two shapes Ripper produces: braced
  # (`{ a: 1 }`) and bare (`update(a: 1)`, an argument-position hash). Both hold
  # their `assoc_new` list at node[1], so one reader covers them.
  LITERAL_HASH_NODES = %i[hash bare_assoc_hash].freeze

  # Every literal key of a Hash literal, in EITHER Ruby spelling — a Symbol
  # (`:date =>` / `date:`) or a String (`"base64Binary" =>`, xml_mini.rb:83).
  # Unlike maybe_record_symbol_hash_keys, which needs the whole hash to be
  # symbol-keyed before it can stand in for a constant's member list, this is
  # per-KEY: a computed key is skipped and its literal siblings still count.
  def literal_hash_keys(node)
    return [] unless node.is_a?(Array) && LITERAL_HASH_NODES.include?(node[0])
    assocs = node[1]
    assocs = assocs[1] if assocs.is_a?(Array) && assocs[0] == :assoclist_from_args
    return [] unless assocs.is_a?(Array)
    assocs.filter_map do |assoc|
      next unless assoc.is_a?(Array) && assoc[0] == :assoc_new
      key = assoc[1]
      assoc_symbol_key(key) ||
        (key.is_a?(Array) && key[0] == :string_literal ? string_literal_value(key) : nil)
    end
  end

  def collect_ivar_option_keys(body)
    keys = []
    walk_for_option_keys(body, OPTION_IVAR_NAMES, {}, keys)
    keys.uniq
  end

  # A Hash key that is a Ruby Symbol, in either spelling: `:language =>` parses
  # as a `symbol_literal`, `language:` as a `@label` carrying its trailing colon.
  def assoc_symbol_key(node)
    return nil unless node.is_a?(Array)
    return node[1].chomp(":") if node[0] == :@label
    symbol_name(node)
  end

  # An Array/Hash literal RHS, recorded by SYNTACTIC kind rather than through
  # literal_value — that folds every non-empty collection to {kind: "expr"},
  # and what the receiver verdict below needs is the collection type, not the
  # elements (`[Encoding::UTF_8, …]` is still an Array).
  COLLECTION_LITERAL_NODES = %i[array hash].freeze

  def maybe_record_collection_constant(name, rhs)
    return unless rhs.is_a?(Array) && COLLECTION_LITERAL_NODES.include?(rhs[0])
    (@file_collection_constants[@current_file] ||= Set.new) << name
    (@file_hash_constants[@current_file] ||= Set.new) << name if rhs[0] == :hash
  end

  def unwrap_freeze(node) # `[...].freeze` → receiver node; otherwise unchanged
    return node unless node.is_a?(Array)
    # No-paren `.freeze` parses as `[:call, recv, ., freeze]`; the paren form
    # `.freeze()` wraps that call in `[:method_add_arg, call, args]`.
    call = node[0] == :method_add_arg ? node[1] : node
    return node unless call.is_a?(Array) && call[0] == :call
    ident_name(call[3]) == "freeze" ? call[1] : node
  end

  # Advisory option-key collection (see options-keys.ts): the sorted, deduped
  # symbol keys read off an `options`/`opts`/`**kwargs` param in the body. An
  # UNDER-approximation — dynamic access and keys consumed in callees are missed.
  def collect_option_keys(body, params, fqn)
    vars = option_var_names(params)
    return [] if vars.empty?
    keys = []
    consts = @const_symbol_arrays[fqn] || {}
    walk_for_option_keys(body, vars, consts, keys)
    keys.uniq.sort
  end

  def option_var_names(params)
    names = Set.new
    (params || []).each do |p|
      if %w[options opts].include?(p[:name])
        names << p[:name]
      elsif p[:kind] == "keyword_rest" && p[:name] != "**"
        names << p[:name]
      end
    end
    names
  end

  OPTION_COPY_METHODS = %w[dup clone merge except slice].to_set

  def walk_for_option_keys(node, vars, consts, keys)
    return unless node.is_a?(Array)
    case node[0]
    when :assign
      target = node[1]
      if target.is_a?(Array) && target[0] == :var_field && target[1].is_a?(Array) &&
          target[1][0] == :@ident
        option_copy?(node[2], vars) ? vars << target[1][1] : vars.delete(target[1][1])
      end
    when :aref
      # options[:foo]
      traverse_for_symbols(node[2], keys) if option_var?(node[1], vars)
    when :opassign
      target = node[1]
      if target.is_a?(Array) && target[0] == :aref_field && option_var?(target[1], vars)
        traverse_for_symbols(target[2], keys)
      end
    when :method_add_arg, :command_call
      # `options.fetch(:k)` (parens) and `options.assert_valid_keys :a` (no
      # parens). A bare `:call` (`options.keys`) never carries a key arg.
      handle_option_call(node, vars, consts, keys)
    end
    node.each { |child| walk_for_option_keys(child, vars, consts, keys) if child.is_a?(Array) }
  end

  def handle_option_call(node, vars, consts, keys)
    case node[0]
    when :method_add_arg
      inner = node[1]
      return unless inner.is_a?(Array) && inner[0] == :call
      recv = inner[1]
      meth = ident_name(inner[3])
      args = node[2]
    when :command_call
      recv = node[1]
      meth = ident_name(node[3])
      args = node[4]
    else
      return
    end
    return unless meth && option_var?(recv, vars)

    if meth == "assert_valid_keys"
      traverse_for_symbols(args, keys)
      const_refs = []
      traverse_for_consts(args, const_refs, keep_absolute: true)
      const_refs.each do |c|
        members = c.start_with?("::") ? resolve_const_symbol_array(c) : consts[c]
        (members || []).each { |s| keys << s }
      end
    elsif meth == "values_at"
      traverse_for_symbols(args, keys)
    elsif OPTION_READER_METHODS.include?(meth)
      syms = []
      traverse_for_symbols(args, syms)
      keys << syms.first if syms.first
    end
  end

  def option_copy?(node, vars)
    return false unless node.is_a?(Array)
    node = node[1] if node[0] == :method_add_block
    call = node[0] == :method_add_arg ? node[1] : node
    return option_var?(call, vars) unless call.is_a?(Array) && call[0] == :call
    meth = ident_name(call[3])
    return false unless OPTION_COPY_METHODS.include?(meth)
    return true if option_copy?(call[1], vars)
    meth == "merge" && node[0] == :method_add_arg && node[2].is_a?(Array) &&
      node[2][0] == :arg_paren && node[2][1].is_a?(Array) && node[2][1][0] == :args_add_block &&
      node[2][1][1].is_a?(Array) && node[2][1][1].any? { |arg| option_copy?(arg, vars) }
  end

  # `options` / `opts` (a local or param, `:@ident`) and `@options` / `@opts`
  # (an ivar) both read as `:var_ref`; the ivar arm carries its leading `@`, so
  # the two name spaces cannot collide inside one `vars` set.
  def option_var?(node, vars)
    return false unless node.is_a?(Array) && node[0] == :var_ref
    inner = node[1]
    return false unless inner.is_a?(Array)
    id = inner[0] == :@ivar ? inner[1] : ident_name(inner)
    !id.nil? && vars.include?(id)
  end

  # Receiver shapes whose method call says nothing about our port (RFC 0083):
  # a plain-Ruby `xs.first` / `opts.fetch` / `[].merge` collides by NAME with an
  # unrelated ported method and makes the wide gate demand the port call it.
  # Only PROVABLY inert receivers qualify — Ripper emits `:var_ref` with an
  # `:@ident` only for an in-scope LOCAL VARIABLE (a bare method call on self is
  # `:vcall`), and a literal receiver is inert by construction. Everything else
  # (`self.x`, ivars, constants, method chains) stays recorded: those are the
  # genuine calls to ported collaborators the gate exists to see.
  INERT_RECEIVER_LITERALS = %i[array hash string_literal symbol_literal dyna_symbol @int].freeze

  def inert_receiver?(recv)
    recv = unfrozen_literal_receiver(recv)
    return false unless recv.is_a?(Array)
    return true if INERT_RECEIVER_LITERALS.include?(recv[0])
    return false unless recv[0] == :var_ref

    inner = recv[1]
    inner.is_a?(Array) && inner[0] == :@ident
  end

  # RFC 0108: inside a `core_ext/**` body, `self` IS the Ruby core object being
  # reopened, so a call naming a Ruby CORE method is a call to Ruby, not to a
  # ported trails collaborator — the gate matches a body call by NAME only, so
  # `size.div` collided with `Duration#div`, `count`/`first` with
  # `Relation#count`/`#first`, `unpack` with `Cache::Entry.unpack`. Same shape
  # as inert_receiver?: the RECEIVER says the call is not a ported-method call.
  #
  # Membership is asked of Ruby itself rather than hard-coded — the extractor
  # loads no Rails, so these classes are pristine core here — which keeps the
  # set exact as Ruby versions move. A core_ext body calling a SIBLING
  # ActiveSupport extension (`blank?`, `in_groups`, `to_fs`) names no core
  # method and is still recorded.
  CORE_MONKEY_PATCH_CLASSES = [
    Array, Hash, String, Symbol, Integer, Float, Numeric, Rational, Complex,
    Range, Regexp, Enumerable, Comparable, Module, Class, Object, Kernel,
    NilClass, TrueClass, FalseClass, Proc, Method, Exception, Struct,
    Time, Date, DateTime, File, IO, Dir, Marshal, Math, Process, Thread,
    Random, Encoding,
  ].freeze

  CORE_METHOD_NAMES = CORE_MONKEY_PATCH_CLASSES.flat_map { |klass|
    klass.public_instance_methods(true) + klass.singleton_methods(true)
  }.map(&:to_s).to_set.freeze

  # Ruby core/stdlib class constants no trails file ports as a class of its own,
  # so `Module.new` / `Marshal.load` is Ruby, not a ported collaborator, wherever
  # it appears. `Time`, `Date`, `String`, `Array`, … are deliberately absent:
  # trails does port those concepts, so a call on that constant can be a real
  # port call.
  #
  # This list is an only-shrink burndown of the receivers trails cannot yet
  # spell, not a permanent rule. A receiver leaves the moment ruby-compat can
  # spell it — `IO`, `Process`, and now `File` and `Dir` already have — and
  # nothing is ever added back to quiet a red run.
  CORE_CLASS_RECEIVERS = %w[
    Module Class Proc Kernel Marshal ObjectSpace GC Thread
    Mutex Encoding Random Signal Struct Method
  ].to_set.freeze

  def core_ext_file?
    !@current_file.nil? && @current_file.include?("core_ext/")
  end

  def core_class_receiver?(recv)
    return false unless recv.is_a?(Array) && recv[0] == :var_ref

    inner = recv[1]
    inner.is_a?(Array) && inner[0] == :@const && CORE_CLASS_RECEIVERS.include?(inner[1])
  end

  # A CONSTANT whose value is an Array or Hash literal in the same file is as
  # inert a receiver as the literal written in place (INERT_RECEIVER_LITERALS):
  # `ALLOWED_ENCODINGS_FOR_TRANSLITERATE.include?(string.encoding)`
  # (inflector/transliterate.rb:66, constant at :12) is Array#include?, not a
  # call to a ported trails `include?`.
  def collection_constant_receiver?(recv)
    return false unless recv.is_a?(Array) && recv[0] == :var_ref

    inner = recv[1]
    return false unless inner.is_a?(Array) && inner[0] == :@const

    (@file_collection_constants[@current_file] || Set.new).include?(inner[1])
  end

  # Inside a `module_eval` / `class_eval` / `Module.new { … }` block, `self` is
  # a Ruby Module, so an UNQUALIFIED call naming a Module method is Ruby
  # metaprogramming rather than a ported collaborator —
  # `deprecate_methods` (deprecation/method_wrappers.rb:35-49) calls
  # `define_method` / `redefine_method` there, and the port assigns the wrapper
  # onto the object instead. `redefine_method` and
  # `silence_redefinition_of_method` are ActiveSupport's own Module extensions
  # (core_ext/module/redefine_method.rb), so Ruby cannot be asked for them.
  # Module's OWN methods only (`false`): the inherited half is Object/Kernel,
  # whose names (`raise`, `send`, `respond_to?`) a block body calls for the
  # ordinary reasons any body does.
  MODULE_EVAL_SELF_METHODS = (
    Module.instance_methods(false) + Module.private_instance_methods(false)
  ).map(&:to_s).to_set.merge(%w[redefine_method silence_redefinition_of_method]).freeze

  MODULE_EVAL_CALL_NAMES = %w[module_eval class_eval module_exec class_exec].to_set.freeze

  def module_eval_self_call?(name, recv)
    recv.nil? && @module_eval_depth > 0 && MODULE_EVAL_SELF_METHODS.include?(name)
  end

  # The callee of a `:method_add_block` whose block body runs with a Module as
  # `self`: `x.module_eval do … end`, a bare `class_eval { … }`, `Module.new { … }`.
  def module_eval_block?(callee)
    return false unless callee.is_a?(Array)

    call = callee[0] == :method_add_arg ? callee[1] : callee
    return false unless call.is_a?(Array)

    case call[0]
    when :call, :command_call
      name = ident_name(call[3])
      return true if MODULE_EVAL_CALL_NAMES.include?(name)
      name == "new" && const_name(call[1]) == "Module"
    when :fcall, :vcall, :command
      MODULE_EVAL_CALL_NAMES.include?(ident_name(call[1]))
    else
      false
    end
  end

  def with_module_eval(entering)
    @module_eval_depth += 1 if entering
    yield
  ensure
    @module_eval_depth -= 1 if entering
  end

  def core_receiver_call?(name, recv)
    return true if module_eval_self_call?(name, recv)
    return false unless CORE_METHOD_NAMES.include?(name)

    core_ext_file? || (!recv.nil? && (core_class_receiver?(recv) || collection_constant_receiver?(recv)))
  end

  # `Proc.new { ... }` ports to an arrow function, which names no callee at all,
  # so the `new` recorded here could never be satisfied by any TS body. The
  # discriminator is the RECEIVER, not the name: `Foo.new` is a real call the TS
  # side already satisfies (extract-ts-api.ts records `constructor` for every
  # `new X()`, and rubyMethodToTs("new") is ["constructor"]), so this verdict is
  # per-SITE — a body with both `Proc.new` and `Foo.new` still records the second.
  def proc_new_receiver?(recv)
    return false unless recv.is_a?(Array) && recv[0] == :var_ref

    inner = recv[1]
    inner.is_a?(Array) && inner[0] == :@const && inner[1] == "Proc"
  end

  INDEXED_ITERATORS = %w[map each select reject flat_map each_with_object].freeze

  def indexed_iterator_receiver?(recv, args)
    return false unless args.all? { |a| a.is_a?(Array) && a[0] == :arg_paren && a[1].nil? }
    return false unless recv.is_a?(Array) && recv[0] == :call && recv[3]

    INDEXED_ITERATORS.include?(ident_name(recv[3]))
  end

  # `Promise.new(...)`, `Promise::Complete.new(...)` and `Promise.wrap(...)` port
  # to the value itself: the native JS promise is the port of
  # `ActiveRecord::Promise` (packages/activerecord/CLAUDE.md § "`ActiveRecord::Promise` is the native
  # promise"), and an awaited body answers one whatever it returns. Like
  # `Proc.new`, the verdict is per SITE and by RECEIVER, so a body's other `new`
  # sites still record.
  NATIVE_PROMISE_CONSTANTS = %w[
    Promise Promise::Complete ActiveRecord::Promise ActiveRecord::Promise::Complete
  ].freeze
  NATIVE_PROMISE_CALLS = %w[new wrap].freeze

  def native_promise_call?(name, recv)
    NATIVE_PROMISE_CALLS.include?(name) && NATIVE_PROMISE_CONSTANTS.include?(const_name(recv))
  end

  LITERAL_NEW_CONSTANTS = %w[Hash Array Concurrent::Array String].freeze

  def core_new_kind(recv, args, has_block)
    return nil unless recv.is_a?(Array) && %i[var_ref const_path_ref top_const_ref].include?(recv[0])
    return nil if has_block

    const = const_name(recv)
    return nil if const.nil?

    no_args = args.all? { |arg| arg.nil? || arg == [:arg_paren, nil] }
    return "literal-new" if no_args && LITERAL_NEW_CONSTANTS.include?(const)

    return "string-new" if !no_args && const == "String"

    "hwia-new" if const.split("::").last == "HashWithIndifferentAccess" && positional_arg_count(args) <= 1
  end

  def positional_arg_count(args)
    args.sum do |arg|
      arg = arg[1] if arg.is_a?(Array) && arg[0] == :arg_paren
      arg.is_a?(Array) && arg[0] == :args_add_block && arg[1].is_a?(Array) ? arg[1].length : 0
    end
  end

  # `weak` collects the occurrences whose receiver was inert; a name only
  # becomes a weak CALL when no non-inert occurrence exists (collect_method_calls).
  def walk_for_calls(node, calls, weak)
    return unless node.is_a?(Array)

    case node[0]
    when :method_add_arg, :fcall, :vcall, :call, :command, :command_call
      callee, args = split_call_node(node)
      walk_call_in_order(callee, args, calls, weak, node.equal?(@block_call),
                         value_used: !@void_statements&.include?(node),
                         method_tail: @method_tail_statements&.include?(node))
      return
    when :super, :zsuper
      # super(args) is [:super, ...]; bare super is [:zsuper]. Both chain to
      # the parent method; record as "super" so calls-parity can flag a ported
      # override that drops the super call. Its arguments precede it, as every
      # other call's do — the TS `super(...)` is an ordinary CallExpression.
      lambdas = []
      node.drop(1).each { |child| walk_arg_node(child, calls, weak, lambdas) }
      calls << "super"
      lambdas.each { |lambda_node| walk_for_calls(lambda_node, calls, weak) }
      return
    when :method_add_block
      # Same order as the plain child walk this used to fall through to — the
      # call first, then its block body — but the body is walked knowing whose
      # `self` it runs under (module_eval_self_call?).
      @block_call = node[1]
      walk_for_calls(node[1], calls, weak)
      with_module_eval(module_eval_block?(node[1])) do
        node.drop(2).each { |child| walk_for_calls(child, calls, weak) if child.is_a?(Array) }
      end
      return
    end

    node.each { |child| walk_for_calls(child, calls, weak) if child.is_a?(Array) }
    note_capture_locals(node)
  end

  # Decompose a call-ish Ripper node into [callee_node, argument_nodes] — the
  # argument list hangs off a different slot in each of Ripper's five call
  # shapes. nil when the node is not a call.
  def split_call_node(node)
    return nil unless node.is_a?(Array)

    case node[0]
    when :method_add_arg then [node[1], node.drop(2)]
    when :command then [[:fcall, node[1]], node.drop(2)]
    when :command_call then [node[0, 4], node.drop(4)]
    when :fcall, :vcall, :call then [node, []]
    end
  end

  # Receiver, then the ARGUMENTS, then the call itself — Ruby's EVALUATION
  # order, matching extract-ts-api.ts#collectCalls; the two orders must agree.
  # Recording evaluation rather than lexical order makes the sequence invariant
  # to hoisting: `add_to_target(build_record(x))` and the port's
  # `const r = await buildRecord(x); addToTarget(r)` — the hoist an `await`
  # forces — record the same two names in the same order.
  #
  # A BLOCK is not walked here: `:method_add_block` falls through to the plain
  # child walk, so a block body lands AFTER the name of the call it hangs off.
  # That is the port's order too — Rails' `xs.each do … end` is normally a
  # `for` loop, whose body follows the iterated expression — and the TS side
  # defers function-expression arguments for exactly this reason.
  def walk_call_in_order(callee, args, calls, weak, has_block = false, value_used: true,
                         method_tail: false)
    name = nil
    recv = nil
    case callee[0]
    when :fcall, :vcall
      # Unqualified method call: foo() or foo
      name = ident_name(callee[1])
      name = nil if callee[0] == :vcall && capture_local?(name)
      name = "raise" if name == "fail" && !@defines_fail && !fail_with_symbol?(args)
    when :call, :command_call
      # Qualified method call: obj.foo
      recv = callee[1]
      walk_for_calls(recv, calls, weak)
      name = ident_name(callee[3]) if callee[3]
    else
      # Not a plain call node (`foo[1](2)`, a chained `method_add_arg`, …) —
      # walk it whole; its arguments still follow.
      walk_for_calls(callee, calls, weak)
    end

    lambdas = []
    args.each { |child| walk_arg_node(child, calls, weak, lambdas) }

    # The call-set half of record_call_site's reader-receiver verdict: the
    # receiver walk above has already recorded the reader's own name, which is
    # the one the port's direct invocation spells, so recording `call` on top of
    # it demands a callee no faithful port writes (RFC 0108).
    name = nil if name == "call" && recv && attr_reader_receiver_name(recv)

    if name && !name.start_with?("_") && name =~ /\A[a-z]/ &&
       !(name == "new" && recv && proc_new_receiver?(recv)) &&
       !(recv && native_promise_call?(name, recv)) &&
       !(name == "with_index" && has_block && indexed_iterator_receiver?(recv, args))
      kind = (name == "new" && core_new_kind(recv, args, has_block)) || receiver_kind(recv)
      kind = "formless" unless form_arm?(name, has_block || block_pass?(args), args)
      calls << name unless kind == "literal-new"
      (@call_receivers[name] ||= Set.new) << kind
      if RECEIVER_NAMED_CALLS.include?(name) && recv && kind != "array"
        tail_delete = name == "delete" && value_used && method_tail
        formless = ((has_block || block_pass?(args)) && BLOCK_ARM_HASH_CALLS.include?(name)) ||
                   (value_used && name == "delete" && !tail_delete) ||
                   (name == "fetch" && positional_arg_count(args) != 2)
        recv_name = name == "merge" ? merge_receiver_name(recv) : receiver_tail_name(recv)
        recv_name = "tail:#{recv_name}" if tail_delete && recv_name
        (@call_receiver_names[name] ||= Set.new) << ((!formless && recv_name) || "?")
      end
      weak << name if (recv && inert_receiver?(recv)) || core_receiver_call?(name, recv)
      if STRING_EVAL_CALLS.include?(name) && string_literal_arg?(args)
        @string_eval_calls&.add(name)
      end
    end

    lambdas.each { |lambda_node| walk_for_calls(lambda_node, calls, weak) }
  end

  # Ripper's argument wrappers — structure, never a call of their own.
  ARG_WRAPPER_NODES = %i[
    arg_paren args args_new args_add args_add_star args_add_block
    bare_assoc_hash assoc_new assoc_splat
  ].freeze

  # An argument subtree, with lambda literals collected rather than walked: a
  # `-> { … }` argument (`scope :active, -> { where(…) }`) is a block in
  # everything but Ripper's node name, and the port spells it as the callback
  # argument extract-ts-api.ts#collectCalls defers — so its body follows the
  # call name there, and must here.
  def walk_arg_node(node, calls, weak, lambdas)
    return unless node.is_a?(Array)

    kind = node[0]
    if kind == :lambda
      lambdas << node
    elsif kind.is_a?(Array) || ARG_WRAPPER_NODES.include?(kind)
      node.each { |child| walk_arg_node(child, calls, weak, lambdas) if child.is_a?(Array) }
    else
      walk_for_calls(node, calls, weak)
    end
  end

  # `attr_writer` is deliberately absent: it declares `foo=` and no `foo`, so a
  # bare `foo` in the body is a real method the class defines some other way
  # (the `@foo ||= …` lazy reader beside a writer is the common pair), and
  # suppressing it would hide a call the port must make.
  ATTR_DECLARATION_COMMANDS = %w[attr_reader attr_accessor].freeze

  # The attribute names a class body declares with `attr_reader` /
  # `attr_accessor`, collected up front rather than as the walk reaches them:
  # `association_scope.rb:52` declares `value_transformation` above its readers,
  # but nothing in Ruby requires that order.
  #
  # Nested `class`/`module` bodies are NOT descended into — their declarations
  # belong to their own scope, which gets its own stack frame — but `class <<
  # self` is, since those readers are read from the same file's class methods.
  def collect_attr_declarations(node, names = Set.new)
    return names unless node.is_a?(Array)
    return names if %i[class module def defs].include?(node[0])

    args =
      case node[0]
      when :command
        node[2] if ATTR_DECLARATION_COMMANDS.include?(ident_name(node[1]))
      when :method_add_arg
        node[2] if node[1].is_a?(Array) && node[1][0] == :fcall &&
                   ATTR_DECLARATION_COMMANDS.include?(ident_name(node[1][1]))
      end
    extract_symbol_args(args).each { |name| names << name } if args

    node.each { |child| collect_attr_declarations(child, names) if child.is_a?(Array) }
    names
  end

  # A bare `value_transformation` in a body that declares it `attr_reader` is an
  # ATTRIBUTE READ, not a method call — Ruby just has no other spelling for one.
  # Its port is a getter or a plain field, and reading one emits no call node on
  # the TS side, so emitting one here pairs the surviving TS calls against the
  # wrong Ruby ones and reports an argument mismatch against a faithful port
  # (RFC 0108). Only the 0-arg, block-less, implicit-receiver (or `self.`) form
  # qualifies: `record.association(association)` (branch.rb:84) passes arguments
  # and stays a call, as does the same name on any other receiver.
  def attr_reader_read?(callee, args, flags)
    names = @attr_names_stack.last
    return false if names.nil? || names.empty?
    return false if flags.include?("block")
    return false unless empty_arg_list?(args)

    case callee[0]
    when :vcall, :fcall then names.include?(ident_name(callee[1]))
    when :call
      return false unless self_receiver?(callee[1])
      name = callee[3].is_a?(Array) ? ident_name(callee[3]) : nil
      !name.nil? && names.include?(name)
    else false
    end
  end

  # The name of the `attr_reader` a bare receiver reads, or nil. A stored Proc
  # is invoked as `value_transformation.call(value)` (association_scope.rb:78)
  # because Ruby has no other spelling for it; the port's callable field is
  # invoked directly, `this.valueTransformation(value)`. So the two bodies do
  # the same one thing, and the site belongs under the READER's name on both
  # sides — recording `call` demands a TS callee that a faithful port cannot
  # write (RFC 0108).
  def attr_reader_receiver_name(recv)
    return nil unless recv.is_a?(Array)

    names = @attr_names_stack.last
    return nil if names.nil? || names.empty?

    name =
      case recv[0]
      when :vcall, :fcall then ident_name(recv[1])
      when :call
        self_receiver?(recv[1]) && recv[3].is_a?(Array) ? ident_name(recv[3]) : nil
      end
    name if name && names.include?(name)
  end

  def empty_arg_list?(args)
    return true if args.nil?
    return false unless args.is_a?(Array)
    return true if args.empty? || args[0] == :args_new
    return empty_arg_list?(args[1]) if args[0] == :arg_paren
    return empty_arg_list?(args[1]) if args[0] == :args_add_block && !args[2].is_a?(Array)
    false
  end

  def self_receiver?(recv)
    return false unless recv.is_a?(Array) && recv[0] == :var_ref

    inner = recv[1]
    inner.is_a?(Array) && inner[0] == :@kw && inner[1] == "self"
  end

  # The argument half of walk_for_calls (RFC 0025 §1). Every syntactic call
  # site is recorded exactly ONCE: record_call_site is terminal — it walks the
  # receiver, emits the site, then walks the arguments — so a `:method_add_arg`
  # wrapping an `:fcall` never re-enters the inner node the naive traversal
  # would record a second time.
  def walk_for_call_args(node, sites)
    return unless node.is_a?(Array)

    case node[0]
    when :method_add_arg, :method_add_block, :command, :command_call, :call, :fcall, :vcall,
         :super, :zsuper
      record_call_site(node, sites, [])
    else
      node.each { |child| walk_for_call_args(child, sites) if child.is_a?(Array) }
      note_capture_locals(node)
    end
  end

  # Ripper hangs the argument node off a different slot per call shape: `node[2]`
  # for `:command` and `:method_add_arg`, `node[4]` for `:command_call`,
  # `node[1]` for `:super`, and nothing at all for a paren-less `:call`.
  def record_call_site(node, sites, flags)
    case node[0]
    when :method_add_block
      # `each { … }` — the block flags the call it wraps, and its body is walked
      # after the site so the stream stays in source order.
      record_call_site(node[1], sites, flags + ["block"])
      with_module_eval(module_eval_block?(node[1])) do
        node.drop(2).each { |child| walk_for_call_args(child, sites) if child.is_a?(Array) }
      end
      return
    when :method_add_arg then callee, args = node[1], node[2]
    when :command then callee, args = node, node[2]
    when :command_call then callee, args = node, node[4]
    when :super then callee, args = node, node[1]
    when :zsuper then callee, args, flags = node, nil, flags + ["zsuper"]
    else callee, args = node, nil
    end

    walk_for_call_args(callee[1], sites) if callee[0] == :call || callee[0] == :command_call

    name = call_site_name(callee)
    name = nil if node.equal?(@raised_new)
    name = nil if callee[0] == :vcall && capture_local?(name)
    # The argument half of walk_for_calls' `Proc.new` verdict: the call-set gate
    # has already agreed the site can never be satisfied, so recording it here
    # would let the argument gate flag a site the other extractor says is gone.
    name = nil if name == "new" && (callee[0] == :call || callee[0] == :command_call) &&
                  proc_new_receiver?(callee[1])
    name = nil if (callee[0] == :call || callee[0] == :command_call) &&
                  native_promise_call?(name, callee[1])
    name = nil if name && attr_reader_read?(callee, args, flags)
    if name == "call" && (callee[0] == :call || callee[0] == :command_call)
      name = attr_reader_receiver_name(callee[1]) || name
    end
    if name
      site_flags = flags.dup
      site_flags << "guarded" if callee[2].is_a?(Array) && callee[2][1] == "&."
      site_flags << "underscored" if name.start_with?("_")
      # The per-SITE half of walk_for_calls' `weak` tally, from the same
      # inert_receiver? verdict: `xs.map` says nothing about the port. Recorded
      # per site rather than folded into a per-method weak NAME set, because a
      # name that is weak at one site can be a genuine ported-collaborator call
      # at another (`Nodes::Union.new` in select_manager.rb#union), and a name
      # filter drops both.
      qualified = callee[0] == :call || callee[0] == :command_call
      site_flags << "weak" if (qualified && inert_receiver?(callee[1])) ||
                              core_receiver_call?(name, qualified ? callee[1] : nil)
      descriptors = describe_args(args, site_flags)
      site = { name: name, args: descriptors, flags: site_flags.uniq }
      if callee[0] == :call || callee[0] == :command_call
        recv = describe_arg(unfrozen_literal_receiver(callee[1]), site_flags)&.sub(/~[a-z]+\z/, "")
        site[:recv] = recv if recv && recv != "?"
        site[:recv_node] = callee[1]
      end
      sites << site
    end

    outer = @raised_new
    @raised_new = name == "raise" ? raised_construction(args) : nil
    walk_for_call_args(args, sites)
    @raised_new = outer
  end

  def raised_construction(args)
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    return nil unless args.is_a?(Array)

    list = args[0] == :args_add_block ? args[1] : args
    first = list.is_a?(Array) ? list[0] : nil
    return nil unless first.is_a?(Array)

    call = first[0] == :method_add_arg ? first[1] : first
    return nil unless call.is_a?(Array) && %i[call command_call].include?(call[0]) &&
                      call[3].is_a?(Array)

    ident_name(call[3]) == "new" ? first : nil
  end

  # The same name filter walk_for_calls applies, so the two streams pair up.
  def call_site_name(callee)
    return "super" if callee[0] == :super || callee[0] == :zsuper

    name =
      if callee[0] == :call || callee[0] == :command_call
        callee[3].is_a?(Array) ? ident_name(callee[3]) : nil
      else
        ident_name(callee[1])
      end
    return nil unless name && name =~ /\A_*[a-z]/
    name
  end

  def describe_args(node, flags)
    return [] unless node.is_a?(Array)
    return [] if node.empty?

    case node[0]
    when :arg_paren then describe_args(node[1], flags)
    when :args_add_block
      if node[2].is_a?(Array)
        flags << "blockpass"
        # What was block-passed, so call-args.ts#tsBlockArgIndex can find it in
        # the TS list the port forwards it through. Described against a scratch
        # flag list: the block itself must not flag the call.
        flags << "blockarg=#{describe_arg(node[2], []).sub(/~[a-z]+\z/, "")}"
      elsif node[2].nil?
        flags << "blockpass"
        flags << "blockarg=id:block"
      end
      describe_args(node[1], flags)
    when :args_add_star
      flags << "splat"
      describe_args(node[1], flags) + ["*splat"] +
        node.drop(3).map { |child| describe_arg(child, flags) }
    else
      # A plain argument list is a bare Array of argument nodes.
      return node.map { |child| describe_arg(child, flags) } if node[0].is_a?(Array)
      [describe_arg(node, flags)]
    end
  end

  # `unary:<op><desc>`, `binop:<op>`, `ternary`, `array`, `hash`, `str-interp` and
  # `?` are the OPAQUE descriptors of RFC 0025 §1 — emitted as-is so the
  # comparator can recognise and skip the site rather than guess at it.
  def describe_arg(node, flags)
    return "?" unless node.is_a?(Array)

    case node[0]
    when :@int, :@float, :@rational, :@imaginary then "num:#{node[1]}"
    when :@label then "sym:#{node[1].chomp(":")}"
    when :@kw
      case node[1]
      when "true", "false" then "bool:#{node[1]}"
      when "nil" then "nil"
      else "id:#{node[1]}"
      end
    when :@ident, :@ivar, :@gvar, :@cvar then "id:#{node[1]}"
    when :@const then "const:#{node[1]}"
    when :var_ref, :var_field, :top_const_ref then describe_arg(node[1], flags)
    when :const_path_ref then describe_arg(node[2], flags)
    when :string_literal then describe_string(node[1])
    when :symbol_literal then "sym:#{ident_name(node[1]) || "?"}"
    when :dyna_symbol
      literal = describe_string(node[1])
      literal.match?(/\Ar?str:/) ? literal.sub("str:", "sym:") : "?"
    when :vcall, :fcall then "id:#{ident_name(node[1]) || "?"}"
    when :call, :command, :command_call, :method_add_arg, :method_add_block
      return "?" if lambda_block?(node)

      unfrozen = unwrap_freeze(node)
      return describe_arg(unfrozen, flags) if unfrozen.is_a?(Array) && unfrozen[0] == :string_literal

      name = nested_call_name(node)
      return "?" unless name

      recv = nested_call_receiver(node)
      RECEIVER_RESTRICTED_ARG_CALLS.include?(name) ? "call:#{name}~#{receiver_kind(recv)}" : "call:#{name}"
    when :array then "array"
    when :hash then describe_hash(node[1], flags)
    when :bare_assoc_hash then describe_kwargs(node[1], flags) || "hash"
    when :binary then describe_binary(node, flags)
    when :unary then describe_unary(node, flags)
    when :ifop then "ternary"
    when :paren then describe_args(node[1], flags).first || "?"
    else "?"
    end
  end

  # `lambda { … }` and `proc do … end` are the literal `->` by another name, so
  # they take its opaque descriptor instead of reading as a call named `lambda`.
  def lambda_block?(node)
    node[0] == :method_add_block && nested_call_receiver(node).nil? &&
      %w[lambda proc].include?(nested_call_name(node))
  end

  def describe_binary(node, flags)
    factors = product_factors(node)
    flags << "product=#{factors.join("*")}" if factors
    "binop:#{node[2]}"
  end

  def product_factors(node)
    if node.is_a?(Array) && node[0] == :binary
      return nil unless node[2] == :*

      left = product_factors(node[1])
      right = product_factors(node[3])
      left && right ? left + right : nil
    else
      factor = describe_arg(node, [])
      factor.start_with?("num:", "id:") ? [factor] : nil
    end
  end

  # Ripper splits `-1` into `[:unary, :-@, [:@int, "1"]]`. Fold the negation
  # back into the value — the fold `literal_value` already applies on the
  # DEFAULT path — so `foo(-1)` compares as `num:-1` rather than taking the
  # whole call site out of the argument gate. Any other unary stays opaque.
  def describe_unary(node, flags)
    inner = node[2]
    if node[1] == :-@ && inner.is_a?(Array) && [:@int, :@float].include?(inner[0])
      "num:-#{inner[1]}"
    else
      operator = node[1] == :not ? "!" : node[1].to_s.delete_suffix("@")
      "unary:#{operator}#{describe_arg(inner, flags)}"
    end
  end

  # Nested calls are recorded by NAME only (RFC 0025 §1); `Foo.new` reads as
  # `constructor`, matching what `new Foo()` already credits on the TS side.
  # A bare `Module.new` (not `Foo::Module.new`) reads as `Module.constructor`:
  # it ports as a plain object (naming-taxonomy.ts#NO_JS_EQUIVALENT).
  def nested_call_name(node)
    case node[0]
    when :method_add_arg, :method_add_block then nested_call_name(node[1])
    when :command then ident_name(node[1])
    when :call, :command_call
      name = node[3].is_a?(Array) ? ident_name(node[3]) : nil
      return name unless name == "new"

      bare_module = node[1].is_a?(Array) && %i[var_ref top_const_ref].include?(node[1][0]) &&
        node[1][1].is_a?(Array) && node[1][1][0] == :@const && node[1][1][1] == "Module"
      bare_module ? "Module.constructor" : "constructor"
    when :fcall, :vcall then ident_name(node[1])
    end
  end

  RECEIVER_RESTRICTED_ARG_CALLS = %w[flatten dup find_all merge!].freeze

  def nested_call_receiver(node)
    case node[0]
    when :method_add_arg, :method_add_block then nested_call_receiver(node[1])
    when :call, :command_call then node[1]
    end
  end

  # `[:string_content, part…]` for a `:string_literal`, a bare part list for a
  # `:dyna_symbol`. An interpolated part makes the whole value opaque.
  def describe_string(node)
    return "?" unless node.is_a?(Array)

    parts = node[0] == :string_content ? node.drop(1) : node
    return "?" unless parts.is_a?(Array)
    return "str:" if parts.empty?
    return "str-interp" unless parts.all? { |p| p.is_a?(Array) && p[0] == :@tstring_content }
    text = parts.map { |p| p[1] }.join
    return "str:#{escape_descriptor_text(text)}" unless text.include?("\\")
    opener = string_opener_at(parts[0][2])&.delete_prefix(":")
    opener = nil unless opener && raw_string_opener?(opener)
    "rstr:#{escape_descriptor_text(opener.to_s).gsub(":", "%3A")}:#{escape_descriptor_text(text)}"
  end

  # The four grammar delimiters, so a string VALUE carrying one does not read as
  # one. Rationale and the inverse: call-args.ts#unescapeDescriptorText.
  def escape_descriptor_text(text)
    text.gsub(/[%,={}]/) { |c| format("%%%02X", c.ord) }
  end

  # A braced `{ … }` is the ObjectLiteralExpression the port writes, and the TS
  # extractor reads that as `kwargs{…}` — so a hash whose keys are all
  # keyword-shaped has to read the same here or every such site is a guaranteed
  # cross-language mismatch. Anything else (string, dynamic or no keys) is the
  # opaque `hash` of RFC 0025 §1.
  def describe_hash(node, flags)
    return "hash" unless node.is_a?(Array) && node[0] == :assoclist_from_args
    describe_kwargs(node[1], flags) || "hash"
  end

  # nil when the assoc list is not keyword-shaped, so the caller can fall back
  # to the opaque descriptor rather than emit a `kwargs{}` full of `?`.
  def describe_kwargs(assocs, flags)
    return nil unless assocs.is_a?(Array) && !assocs.empty?

    pairs = assocs.map do |assoc|
      return nil unless assoc.is_a?(Array)
      case assoc[0]
      when :assoc_new
        key = assoc_key_name(assoc[1])
        return nil unless key
        "#{key}=#{describe_arg(assoc[2], flags)}"
      when :assoc_splat
        flags << "splat"
        "**splat"
      else return nil
      end
    end
    "kwargs{#{pairs.join(",")}}"
  end

  # `k:` and `:k =>` both spell the bare identifier key a TS object literal has.
  def assoc_key_name(key)
    return nil unless key.is_a?(Array)
    return key[1].chomp(":") if key[0] == :@label
    ident_name(key[1]) if key[0] == :symbol_literal
  end

  def collect_dep_refs(node, constants, identifiers, refs)
    return unless node.is_a?(Array)

    case node[0]
    when :const_path_ref
      name = const_name(node)
      if name
        root = name.split("::").first
        refs << name if constants.include?(root)
      end
      return
    when :@const
      refs << node[1] if constants.include?(node[1])
      return
    when :@ident
      refs << node[1] if identifiers.include?(node[1])
      return
    end

    node.each { |child| collect_dep_refs(child, constants, identifiers, refs) if child.is_a?(Array) }
  end

  # ---- Helpers ----

  # Earliest source line under `node`. Ripper's SCANNER events carry a
  # `[lineno, column]` tuple as their last element (e.g.
  # `[:@ident, "from_database", [7, 8]]`); parser events don't, so recurse
  # until one turns up.
  #
  # The scanner-event gate (`:@`-prefixed head) is what makes this exact rather
  # than a guess: shape alone ("last element is a 2-Integer array") would also
  # match any parser event that happened to end in one, and silently yield a
  # line from the wrong subtree. Only scanner events ever carry positions, so
  # checking the head costs nothing and removes the ambiguity.
  def first_line(node)
    return nil unless node.is_a?(Array)

    head = node[0]
    if head.is_a?(Symbol) && head.to_s.start_with?("@")
      tail = node.last
      if tail.is_a?(Array) && tail.length == 2 &&
         tail[0].is_a?(Integer) && tail[1].is_a?(Integer)
        return tail[0]
      end
    end

    node.each do |child|
      line = first_line(child)
      return line if line
    end
    nil
  end

  def collect_assigned_ivars(node, out, cvars = nil)
    return unless node.is_a?(Array)
    if node[0] == :var_field && node[1].is_a?(Array) && node[1][0] == :@ivar
      out << node[1][1].delete_prefix("@")
    elsif cvars && node[0] == :var_field && node[1].is_a?(Array) && node[1][0] == :@cvar
      cvars << node[1][1].delete_prefix("@@")
    elsif node[0] == :method_add_arg && (name = self_ivar_set_target(node))
      out << name
    end
    node.each { |child| collect_assigned_ivars(child, out, cvars) if child.is_a?(Array) }
  end

  def self_ivar_set_target(node)
    recv = node[1]
    ident = case recv&.first
            when :fcall then recv[1]
            when :call
              r = recv[1]
              r.is_a?(Array) && r[0] == :var_ref && r[1].is_a?(Array) && r[1][0..1] == [:@kw, "self"] ? recv[3] : nil
            end
    return nil unless ident.is_a?(Array) && ident[0] == :@ident && ident[1] == "instance_variable_set"
    args = node[2]
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    first = args.is_a?(Array) && args[0] == :args_add_block && args[1].is_a?(Array) ? args[1][0] : nil
    return nil unless first.is_a?(Array)
    case first[0]
    when :symbol_literal
      sym = first[1]
      sym = sym[1] if sym.is_a?(Array) && sym[0] == :symbol
      sym.is_a?(Array) && sym[0] == :@ivar ? sym[1].delete_prefix("@") : nil
    when :dyna_symbol, :string_literal
      parts = first[1]
      return nil unless parts.is_a?(Array) && parts[0] == :string_content && parts.size == 2
      lit = parts[1]
      lit.is_a?(Array) && lit[0] == :@tstring_content && lit[1].match?(/\A@\w+\z/) ? lit[1].delete_prefix("@") : nil
    end
  end

  def record_class_body_ivar(node)
    lhs = node[1]
    return unless lhs.is_a?(Array) && lhs[0] == :var_field && lhs[1].is_a?(Array) &&
                  %i[@ivar @cvar].include?(lhs[1][0])
    target = @classes[current_fqn] || @modules[current_fqn]
    return unless target

    name = lhs[1][1].sub(/\A@@?/, "")
    (target[:classIvars] ||= Set.new) << name
    (target[:moduleIvars] ||= Set.new) << name if @modules[current_fqn].equal?(target)
  end

  def record_attr_ivars(args, prefix, on_singleton = false)
    fqn = current_fqn
    target = @classes[fqn] || @modules[fqn]
    return unless target
    out = on_singleton || @in_sclass ? (target[:classIvars] ||= Set.new) : (target[:ivars] ||= Set.new)
    extract_symbol_args(args).each { |name| out << "#{prefix}#{name}" }
  end

  def new_class_info(name, fqn)
    {
      name: name,
      fqn: fqn,
      superclass: nil,
      file: @current_file,
      includes: [],
      extends: [],
      prepends: [],
      instanceMethods: [],
      classMethods: [],
    }
  end

  def walk_body(node)
    return unless node.is_a?(Array)
    if node[0] == :bodystmt || node[0] == :body_stmt
      node.each { |child| walk(child) if child.is_a?(Array) }
    else
      walk(node)
    end
  end

  def const_name(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :@const
      node[1]
    when :const_ref
      const_name(node[1])
    when :const_path_ref, :const_path_field
      left = const_name(node[1])
      right = const_name(node[2])
      [left, right].compact.join("::")
    when :top_const_ref
      const_name(node[1])
    when :var_ref
      const_name(node[1])
    when :method_add_arg
      # e.g. `Struct.new(:a, :b)` — capture the receiver const so that
      # `class X < Struct.new(...)` records `X`'s superclass as `Struct`.
      inner = node[1]
      inner.is_a?(Array) && inner[0] == :call ? const_name(inner[1]) : nil
    when :call, :command_call
      # :call     → `Struct.new(:a)` (with parens)
      # :command_call → `Struct.new :a` (no parens)
      const_name(node[1])
    else
      nil
    end
  end

  def delegate_class_target(node)
    return nil unless node.is_a?(Array) && node[0] == :method_add_arg
    fcall = node[1]
    return nil unless fcall.is_a?(Array) && fcall[0] == :fcall && fcall[1].is_a?(Array) &&
                      fcall[1][1] == "DelegateClass"
    args = node[2]
    args = args[1] if args.is_a?(Array) && args[0] == :arg_paren
    args = args[1] if args.is_a?(Array) && args[0] == :args_add_block
    args.is_a?(Array) ? args[0] : nil
  end

  def find_params(def_node)
    # def node: [:def, name, params_or_paren, body]
    params = def_node[2]
    if params.is_a?(Array) && params[0] == :paren
      params[1]
    else
      params
    end
  end

  def find_params_defs(defs_node)
    # defs node: [:defs, receiver, dot, name, params_or_paren, body]
    params = defs_node[4]
    if params.is_a?(Array) && params[0] == :paren
      params[1]
    else
      params
    end
  end

  def extract_const_args(args, keep_absolute: false)
    results = []
    return results unless args.is_a?(Array)
    traverse_for_consts(args, results, keep_absolute: keep_absolute)
    results
  end

  def extract_const_args_from_paren(args, keep_absolute: false)
    results = []
    return results unless args.is_a?(Array)
    traverse_for_consts(args, results, keep_absolute: keep_absolute)
    results
  end

  # `keep_absolute` preserves the leading `::` of an absolute reference
  # (`include ::Foo`) so `lookup_ancestor` can honour Ruby's rule that `::`
  # bypasses lexical scope. Off by default: other callers key into hashes of
  # bare constant names and must keep seeing `Foo`.
  def traverse_for_consts(node, results, keep_absolute: false)
    return unless node.is_a?(Array)
    case node[0]
    when :const_path_ref, :@const, :var_ref, :top_const_ref, :const_ref
      name = keep_absolute ? qualified_const_name(node) : const_name(node)
      results << name if name
    else
      node.each { |child| traverse_for_consts(child, results, keep_absolute: keep_absolute) }
    end
  end

  # `const_name` with a leading `::` restored when the reference was written
  # absolutely — `::Foo` and `::A::B` both keep the marker; `A::B` does not.
  def qualified_const_name(node)
    name = const_name(node)
    return nil unless name
    absolute_const_ref?(node) ? "::#{name}" : name
  end

  # True when the leftmost element of a constant reference is `::`. Ripper
  # nests the qualifier leftwards, so `::A::B` is
  # `const_path_ref(top_const_ref(A), B)` and the relative `A::B` is
  # `const_path_ref(var_ref(A), B)` — recursing on node[1] separates them.
  # (`:top_const_path_ref` is not a Ripper event; `Ripper::PARSER_EVENTS`
  # defines only `:top_const_ref` and `:top_const_field`.)
  def absolute_const_ref?(node)
    return false unless node.is_a?(Array)
    case node[0]
    when :top_const_ref
      true
    when :const_path_ref, :var_ref, :const_ref
      absolute_const_ref?(node[1])
    else
      false
    end
  end

  # Members of every `*CONST` splat in an argument list whose constant is a
  # recorded symbol array — `attr_accessor(*PROPERTIES)`
  # (activerecord/lib/active_record/encryption/context.rb:15).
  def star_const_symbols(node, results = [])
    return results unless node.is_a?(Array)
    if node[0] == :args_add_star
      star = node[2]
      if star.is_a?(Array) && star[0] == :var_ref &&
         star[1].is_a?(Array) && star[1][0] == :@const
        results.concat(resolve_const_symbol_array(star[1][1]) || [])
      end
    end
    node.each { |child| star_const_symbols(child, results) }
    results
  end

  def extract_symbol_args(args)
    results = []
    return results unless args.is_a?(Array)
    traverse_for_symbols(args, results)
    results
  end

  def extract_symbol_args_from_paren(args)
    results = []
    return results unless args.is_a?(Array)
    traverse_for_symbols(args, results)
    results
  end

  def traverse_for_symbols(node, results)
    return unless node.is_a?(Array)
    case node[0]
    when :symbol_literal, :dyna_symbol
      name = symbol_name(node)
      results << name if name
    when :@label
      # label like `name:` in keyword args
    else
      node.each { |child| traverse_for_symbols(child, results) }
    end
  end

  def symbol_name(node)
    return nil unless node.is_a?(Array)
    case node[0]
    when :symbol_literal
      inner = node[1]
      return ident_name(inner) if inner.is_a?(Array) && inner[0] == :symbol
      inner.is_a?(Array) ? ident_name(inner[1]) : nil
    when :dyna_symbol
      content = node[1]
      content = content[1..] if content.is_a?(Array) && content[0] == :string_content
      return nil unless content.is_a?(Array) && content.length == 1
      part = content[0]
      part.is_a?(Array) && part[0] == :@tstring_content ? part[1] : nil
    else
      nil
    end
  end

  def ident_name(node)
    return nil if node.nil?
    return node if node.is_a?(String)
    if node.is_a?(Array)
      return node[1] if node[0] == :@ident
      return node[1] if node[0] == :@label
      return node[1] if node[0] == :@kw
      return node[1] if node[0] == :@const
      return node[1] if node[0] == :@op
      if [:rest_param, :blockarg, :kwrest_param].include?(node[0])
        return ident_name(node[1])
      end
      if node[0] == :symbol
        return ident_name(node[1])
      end
    end
    nil
  end
end

# ---- Main ----

C_EXT_DIRS = {
  "pg" => { dir: "ext", files: { "pg_errors.c" => "exceptions.rb" } },
  "libxml" => { dir: "ext/libxml", files: {}, superclasses_only: true },
}.freeze

def run
  # Validate per-package paths (the JSON manifest may include paths the user
  # hasn't fetched yet, e.g. a fresh checkout that skipped pnpm vendor:fetch).
  PACKAGE_DIRS.each do |pkg, dir|
    next if File.directory?(dir)
    abort "Lib directory for #{pkg} not found at #{dir}. Run `pnpm vendor:fetch` first."
  end

  FileUtils.mkdir_p(OUTPUT_DIR)

  manifest = {
    source: "ruby",
    generatedAt: Time.now.utc.iso8601,
    extractorHash: EXTRACTOR_HASH,
    inputsHash: Digest::SHA256.hexdigest(
      ruby_api_inputs.map { |f| File.binread(f) }.join
    )[0, 16],
    packageConfigs: ruby_api_package_configs,
    packages: {},
  }

  hosted_files = PACKAGE_EXTRA_DIRS.values.flatten.grep(/\.rb\z/).map { |f| f.sub("/./", "/") }

  cache = ExtractionCache.new(ENV["LOCKFILE_PATH"])
  PACKAGE_DIRS.each do |pkg_name, pkg_dir|
    next unless File.directory?(pkg_dir)

    if (cached = cache.read(pkg_name))
      manifest[:packages][pkg_name] = cached
      next
    end

    extractor = ApiExtractor.new
    rb_files = Dir.glob(File.join(pkg_dir, "**", "*.rb")).sort

    puts "Processing #{pkg_name}: #{rb_files.length} files..."

    rb_files.each do |filepath|
      extractor.process_file(filepath, pkg_dir)
    end
    extractor.drop_files!(rb_files & hosted_files, pkg_dir)

    PACKAGE_EXTRA_DIRS.fetch(pkg_name, []).each do |extra_dir|
      abort "Extra lib path for #{pkg_name} not found at #{extra_dir}." unless File.exist?(extra_dir)
      extra_root = extra_dir.include?("/./") ? extra_dir.split("/./").first : extra_dir
      extra_files = File.file?(extra_dir) ? [extra_dir] : Dir.glob(File.join(extra_dir, "**", "*.rb")).sort
      extra_files.each do |filepath|
        extractor.process_file(filepath.sub("/./", "/"), extra_root)
      end
    end

    # A gem's `libEntryFile` is walked as an ordinary file, relative to its own
    # directory, so it records as `arel.rb` — the path `packages/arel/lib/arel.ts`
    # maps onto. Otherwise the top-level umbrella file (`<libPath>.rb`, one level
    # above the package's libPath and outside the glob above) is scanned for its
    # declarations. See ApiExtractor#scan_umbrella_file.
    entry_file = PACKAGE_ENTRY_FILES[pkg_name]
    umbrella_file = "#{pkg_dir.sub(%r{/\z}, '')}.rb"
    if entry_file
      abort "Entry file for #{pkg_name} not found at #{entry_file}." unless File.file?(entry_file)
      extractor.process_file(entry_file, File.dirname(entry_file))
    elsif File.file?(umbrella_file)
      extractor.scan_umbrella_file(umbrella_file, pkg_dir)
    end
    extractor.send(:finish_forwarded_class_eval_macros)

    C_EXT_DIRS.fetch(pkg_name, nil)&.then do |ext|
      gem_root = pkg_dir.sub(%r{/lib(?:/.*)?/?\z}, "")
      extractor.process_c_ext_dir(File.join(gem_root, ext[:dir]), ext[:files],
                                superclasses_only: ext.fetch(:superclasses_only, false))
    end

    # Replay `CONST.each` codegen loops whose constant lives in a file that
    # sorts after the reader — now that every file in the package is recorded.
    extractor.resolve_pending_const_loops!

    # Drop define_method entries a literal `def` in the same bucket supersedes.
    extractor.dedupe_define_methods!

    # Fill alias param lists from their targets now that every file in the
    # package has been seen (a reopened class may define the target elsewhere).
    extractor.resolve_aliases!
    extractor.resolve_method_missing_forwards!
    extractor.resolve_boot_mixins!

    # Normalize into the JSON shape. Non-public methods are kept (tagged
    # `internal: true`) so consumers can opt into private-API coverage.
    classes = {}
    extractor.classes.each do |fqn, info|
      classes[fqn] = normalize_class_info(info)
    end

    modules = {}
    extractor.modules.each do |fqn, info|
      modules[fqn] = normalize_class_info(info)
    end

    manifest[:packages][pkg_name] = cache.write(pkg_name, {
      classes: classes,
      modules: modules,
      fileConstants: extractor.file_constants,
      fileHashKeys: extractor.file_hash_keys.transform_values { |ks| ks.to_a.sort },
      hookMixins: extractor.hook_mixins,
      loadHookTargets: extractor.load_hook_targets,
      superclassGuards: extractor.classes.transform_values { |info| info[:superclassGuard] }.compact,
    })
  end
  link_packages!(manifest[:packages])

  # Print summary
  manifest[:packages].each do |pkg, data|
    class_count = data[:classes].length
    module_count = data[:modules].length
    all_methods = data[:classes].values.flat_map { |c| c[:instanceMethods] + c[:classMethods] } +
                  data[:modules].values.flat_map { |m| m[:instanceMethods] + m[:classMethods] }
    internal_count = all_methods.count { |m| m[:internal] }
    public_count = all_methods.length - internal_count
    puts "  #{pkg}: #{class_count} classes, #{module_count} modules, " \
         "#{public_count} public methods (#{internal_count} internal)"
  end

  output_path = ENV.fetch("RUBY_API_OUTPUT_PATH", File.join(OUTPUT_DIR, "rails-api.json"))
  File.write(output_path, JSON.pretty_generate(manifest))
  puts "\nWritten to #{output_path}"
end

def link_packages!(packages)
  # An `on_load` hook's include lands on classes in whichever package runs the
  # hook, so it is resolved once every package has been extracted.
  hook_mixins = packages.values.flat_map { |data| data.delete(:hookMixins) }
  packages.each_value do |data|
    data.delete(:loadHookTargets).each do |hook, fqns|
      fqns.map(&:to_sym).each do |fqn|
        info = data[:classes][fqn] || data[:modules][fqn]
        next unless info
        hook_mixins.select { |m| m[:hook] == hook.to_s }.each do |m|
          (info[:bootMixins] ||= []) << m[:statement] unless info[:bootMixins]&.include?(m[:statement])
        end
      end
    end
  end
  resolve_superclass_guards!(packages.values)
end

def resolve_superclass_guards!(packages)
  all = packages.flat_map { |data| [data[:modules], data[:classes]] }.reduce({}, :merge).transform_keys(&:to_s)
  packages.each do |data|
    data.delete(:superclassGuards).each do |fqn, guard|
      next if ApiExtractor.new.send(:lookup_ancestor, guard[:defined], guard[:scope], all)
      data[:classes][fqn][:superclass] = guard[:else]
    end
  end
end

def tag_internal(methods)
  methods.map do |m|
    if (m[:docVisibility] || m[:visibility]) == "public"
      m
    else
      m.merge(internal: true)
    end
  end
end

def normalize_class_info(info)
  {
    name: info[:name],
    fqn: info[:fqn],
    superclass: info[:superclass],
    file: info[:file],
    includes: info[:includes].uniq,
    extends: info[:extends].uniq,
    instanceMethods: tag_internal(info[:instanceMethods]),
    classMethods: tag_internal(info[:classMethods]),
  }.tap do |out|
    out[:delegateClass] = true if info[:delegateClass]
    out[:constantizedSuperclass] = true if info[:constantizedSuperclass]
    out[:forwardedMethods] = info[:forwardedMethods] if info[:forwardedMethods]
    out[:prepends] = info[:prepends].uniq if info[:prepends]&.any?
    out[:mixinOrder] = info[:mixinOrder] if info[:mixinOrder]&.any?
    out[:includedHookMixins] = info[:includedHookMixins] if info[:includedHookMixins]&.any?
    out[:bootMixins] = info[:bootMixins] if info[:bootMixins]&.any?
    out[:ivars] = info[:ivars].to_a.sort if info[:ivars]&.any?
    out[:classIvars] = info[:classIvars].to_a.sort if info[:classIvars]&.any?
    out[:privateConstants] = info[:privateConstants].sort if info[:privateConstants]
    out[:moduleIvars] = info[:moduleIvars].to_a.sort if info[:moduleIvars]&.any?
  end
end

run if __FILE__ == $PROGRAM_NAME
