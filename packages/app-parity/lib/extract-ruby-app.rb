# frozen_string_literal: true

# Lists, per Ruby file of a Rails application, the methods, scopes and filters
# it defines, the params it permits and the tests it declares, for a model the
# macros each class or module body calls, for a config file the settings it
# assigns, the calls a schema.rb, a migration or a routes file makes, the tasks a
# .rake file defines, and the databases config/database.yml names. Read by
# app-compare.ts and scaffold.ts.
#
# Usage: ruby extract-ruby-app.rb '{"filters":[],"models":[],"levels":[],"sorbet":["sorbet","<struct class>"]}' < {"<path>":["<level>","<source>"]}
require "json"
require "pathname"
require "prism"
require "psych"
require_relative "sorbet"

class MacroCall
  NON_LITERAL = "<non-literal>"
  LAMBDA = "<lambda>"
  CALLBACK = /\A(before|after|around)_\w+\z/
  VALIDATION = /\Avalidates?\z|\Avalidates_\w+\z/
  RESOLVED = /\A(in|within|with|without|minimum|maximum|is|(greater|less)_than(_or_equal_to)?|equal_to|other_than|only_integer|message|too_short|too_long|wrong_length)\z/
  ASSOCIATIONS = %i[has_many has_one belongs_to has_and_belongs_to_many delegated_type].freeze
  ATTRIBUTES = %i[
    scope enum has_secure_password has_one_attached has_many_attached
    has_rich_text store store_accessor serialize has_secure_token attribute
    generates_token_for alias_attribute
  ].freeze
  SEVERAL = %i[delegate include normalizes encrypts attr_readonly accepts_nested_attributes_for].freeze
  DEFAULT_NAMES = { has_secure_password: "password", has_secure_token: "token" }.freeze

  singleton_class.attr_accessor :app_macros

  def self.single?(name) = ASSOCIATIONS.include?(name) || ATTRIBUTES.include?(name)
  def self.match?(name) = single?(name) || several?(name) || app_macros.include?(name)
  def self.literal(node) = allocate.send(:literal, node)
  def self.several?(name) = SEVERAL.include?(name) || name.match?(CALLBACK) || name.match?(VALIDATION)

  def initialize(node, inherited = {})
    @macro = node.name
    @line = node.location.start_line
    @block = node.block.is_a?(Prism::BlockNode) ? { block: true } : {}
    *positional, last = node.arguments&.arguments
    @inherited = positional.empty? && last.is_a?(Prism::LambdaNode) ? {} : inherited
    if last.is_a?(Prism::KeywordHashNode) || (last.is_a?(Prism::HashNode) && (@macro != :enum || @inherited.any?))
      @options = last
    elsif last
      positional << last
    end
    @positional = positional
  end

  def rows
    return old_enum_rows if @macro == :enum && @positional.empty?
    unless self.class.single?(@macro)
      return names.map.with_index { |name, i| row(name, options).merge(i.zero? ? {} : { joined: true }) }
    end

    [row(names.first, positional_options.merge(options))]
  end

  def merged_options
    read = pairs(@options)
    read["**"] = NON_LITERAL if @macro == :with_options && @positional.any?
    deep_merge(@inherited, read)
  end

  def value = literal(@options || @positional.last)

  private

  def deep_merge(hash, other)
    hash.merge(other) { |_, a, b| a.is_a?(Hash) && b.is_a?(Hash) ? deep_merge(a, b) : b }
  end

  def row(name, options) = { macro: @macro, name:, options:, line: @line, **@block }

  def names
    nodes = @positional.flat_map { |node| node.is_a?(Prism::ArrayNode) ? node.elements : [node] }
    return nodes.map { |node| name_of(node) } if nodes.any?
    return [DEFAULT_NAMES.fetch(@macro, NON_LITERAL)] if self.class.single?(@macro) || self.class.several?(@macro)

    [""]
  end

  def positional_options
    rest = @positional.drop(1)
    case @macro
    when *ASSOCIATIONS then rest.empty? ? {} : { "scope" => literal(rest.first) }
    when :enum then rest.empty? ? {} : { "values" => literal(rest.first) }
    when :store_accessor then { "keys" => literals(rest.flat_map { |node| node.is_a?(Prism::ArrayNode) ? node.elements : [node] }) }
    when :serialize then rest.empty? ? {} : { "class_name_or_coder" => literal(rest.first) }
    when :attribute then rest.empty? ? {} : { "cast_type" => literal(rest.first) }
    when :alias_attribute then rest.empty? ? {} : { "old_name" => literal(rest.first) }
    else {}
    end
  end

  def options
    read = merged_options
    @macro == :enum && @positional.one? ? { "values" => read } : read
  end

  def old_enum_rows
    settings, enums = merged_options.partition { |key, _| key.start_with?("_") }.map(&:to_h)
    enums.map { |name, values| row(name == "**" ? NON_LITERAL : name, { "values" => values }.merge(settings.transform_keys { |key| key.delete_prefix("_") })) }
  end

  def pairs(hash, resolves = @macro == :with_options || VALIDATION.match?(@macro))
    (hash&.elements || []).to_h do |element|
      next ["**", NON_LITERAL] unless element.is_a?(Prism::AssocNode)

      key = element.key
      name = text?(key) ? key.unescaped : key.slice
      is_symbol = resolves && RESOLVED.match?(name) && element.value.is_a?(Prism::SymbolNode)
      value = name == "validate" && element.value.is_a?(Prism::HashNode) ? pairs(element.value, true) : literal(element.value)
      [name, is_symbol ? ":#{value}" : value]
    end
  end

  def text?(node) = node.is_a?(Prism::SymbolNode) || node.is_a?(Prism::StringNode)

  def name_of(node)
    case node
    when Prism::SymbolNode, Prism::StringNode then node.unescaped
    when Prism::ConstantReadNode, Prism::ConstantPathNode then node.slice
    else NON_LITERAL
    end
  end

  def literals(nodes) = nodes.grep(Prism::SplatNode).any? ? NON_LITERAL : nodes.map { |node| literal(node) }

  def literal(node)
    case node
    when Prism::SymbolNode, Prism::StringNode then node.unescaped
    when Prism::LambdaNode then LAMBDA
    when Prism::IntegerNode, Prism::FloatNode then node.value
    when Prism::TrueNode then true
    when Prism::FalseNode then false
    when Prism::NilNode then nil
    when Prism::ArrayNode then literals(node.elements)
    when Prism::HashNode then pairs(node)
    when Prism::RegularExpressionNode then regexp(node)
    when Prism::RangeNode then range(node)
    when Prism::ParenthesesNode then node.body.is_a?(Prism::StatementsNode) && node.body.body.one? ? literal(node.body.body.first) : NON_LITERAL
    when Prism::CallNode then node.name == :index_by && node.block&.slice == "&:itself" ? indexed(literal(node.receiver)) : callable(node)
    else NON_LITERAL
    end
  end

  def regexp(node)
    return NON_LITERAL if node.ascii_8bit? || node.euc_jp? || node.windows_31j?

    { "$regexp" => [node.unescaped, { i: node.ignore_case?, m: node.multi_line?, x: node.extended? }.select { |_, on| on }.keys.join] }
  end

  def range(node)
    ends = [node.left, node.right].map { |bound| bound && literal(bound) }
    ends.include?(NON_LITERAL) ? NON_LITERAL : { "$range" => [*ends, node.exclude_end?] }
  end

  def callable(node) = node.block.is_a?(Prism::BlockNode) && node.slice.match?(/\A(lambda|proc|Proc\.new)\b/) ? LAMBDA : NON_LITERAL

  def indexed(labels) = labels.is_a?(Array) && labels.none?(NON_LITERAL) ? labels.to_h { |label| [label.to_s, label] } : NON_LITERAL
end

class StateMachine < MacroCall
  DSLS = {
    machine: {
      state: nil, event: :event, initial_state: nil, attribute_name: nil,
      **%i[after_all_transitions after_all_transactions before_all_transactions before_all_events after_all_events error_on_all_events ensure_on_all_events].to_h { |name| [name, nil] }
    },
    event: { transitions: :transition, **%i[after after_commit after_transaction before before_transaction ensure error before_success success].to_h { |name| [name, nil] } },
    transition: %i[on_transition guard after success].to_h { |name| [name, nil] }
  }.freeze

  def self.opens?(node) = node.name == :aasm && (node.block.is_a?(Prism::BlockNode) || !node.arguments.nil?)

  def row
    name, = names_of(@positional)
    { macro: :aasm, name: name.is_a?(Hash) ? NON_LITERAL : name || "default", options: pairs(@options), line: @line, statements: statements_of(@body, :machine), **(name.is_a?(Hash) ? { constant: name["$constant"] } : {}) }
  end

  def initialize(node)
    super
    @body = node.block
  end

  private

  def names_of(nodes) = nodes.flat_map { |node| node.is_a?(Prism::ArrayNode) ? node.elements : [node] }.map { |node| literal(node) }

  def statements_of(block, dsl)
    return [] unless block.is_a?(Prism::BlockNode) && block.body.is_a?(Prism::StatementsNode)

    receivers = ["self", *block.parameters&.then { |list| list.is_a?(Prism::BlockParametersNode) ? list.parameters&.requireds&.first&.slice : nil }]
    block.body.body.map { |node| statement(node, dsl, receivers) }
  end

  def known?(node, dsl, receivers) = node.is_a?(Prism::CallNode) && DSLS[dsl].key?(node.name) && receivers.include?(node.receiver&.slice || "self")

  def statements_in(node, dsl, receivers)
    node.compact_child_nodes.flat_map { |child| known?(child, dsl, receivers) ? [statement(child, dsl, receivers)] : statements_in(child, dsl, receivers) }
  end

  def statement(node, dsl, receivers)
    line = node.location.start_line
    return { call: nil, source: node.slice.lines.first.strip, line:, statements: statements_in(node, dsl, receivers) } unless known?(node, dsl, receivers)

    nested = DSLS[dsl][node.name]
    *args, last = node.arguments&.arguments
    options = last if last.is_a?(Prism::KeywordHashNode) || last.is_a?(Prism::HashNode)
    args << last if last && options.nil?
    { call: node.name, args: names_of(args), options: pairs(options), line:, block: !node.block.nil?, **(nested ? { statements: statements_of(node.block, nested) } : {}) }
  end

  def literal(node)
    return { "$constant" => node.slice } if node.is_a?(Prism::ConstantReadNode) || node.is_a?(Prism::ConstantPathNode)

    super
  end
end

module Titles
  private

  def title(args)
    first, *rest = args.reject { |arg| arg.is_a?(Prism::KeywordHashNode) || arg.is_a?(Prism::HashNode) }
    parts = [first, *rest.grep_v(Prism::SymbolNode)].compact.map { |arg| title_of(arg) }
    { name: parts.map { |part| part[:name] }.join(" "), interpolated: parts.any? { |part| part[:interpolated] } }
  end

  def title_of(node)
    case node
    when Prism::StringNode, Prism::SymbolNode then { name: node.unescaped, interpolated: false }
    when Prism::ConstantReadNode, Prism::ConstantPathNode then { name: node.slice, interpolated: false }
    when Prism::EmbeddedStatementsNode then code(node.statements)
    when Prism::InterpolatedStringNode
      parts = node.parts.map { |part| title_of(part) }
      { name: parts.map { |part| part[:name] }.join, interpolated: parts.any? { |part| part[:interpolated] } }
    else code(node)
    end
  end

  def code(node) = interpolation(node&.slice.to_s)

  def interpolation(source)
    { name: "\#{#{source.sub(/\{.*\}/m, "…").delete("{}").split.join(" ")}}", interpolated: true }
  end
end

class AppVisitor < Prism::Visitor
  include Titles

  CONDITIONS = %w[only except if unless wait attempts queue priority jitter report every].freeze
  STREAMS = %i[stream_from stream_for stream_or_reject_for].freeze
  PARAMS_READERS = %i[require fetch dig [] expect].freeze

  def extracted
    fold_class_methods
    concerns = @models.select { |owner, _| @owned[owner][:concern] || @hooked.include?(owner) }
    macros = @model_file ? { models: @models } : { models: {}, concerns: }
    macros[:macros] = @models.transform_values { |rows| rows.select { |row| @declared.include?(row[:macro]) } } if @declared.any?
    macros[:machines] = @machines if @machines.any?
    { methods: @methods, tests: @tests, filters: @filters, permits: @permits, **macros, owners: @owned }
  end

  def initialize(level, macros, declared)
    super()
    @declared = declared
    @level = level
    @test_file = level == "tests"
    @model_file = level == "models"
    @declaring = false
    @models = {}
    @machines = {}
    @in_hook = false
    @option_mergers = { "self" => {} }
    @macros = macros
    @owners = []
    @owned = {}
    @hooked = []
    @borrowed = false
    @test_defs = {}
    @singleton = 0
    @on_instance = false
    @in_class = false
    @visibility = :public
    @methods = []
    @tests = []
    @described = nil
    @filters = []
    @permits = []
    @paths = {}
  end

  def visit_class_node(node) = with_owner(node, true, node.superclass&.slice) { super }
  def visit_module_node(node) = with_owner(node, false) { super }
  def visit_block_node(node) = with_visibility(@visibility) { with_paths(@paths.except(*node.locals)) { super } }

  def visit_local_variable_write_node(node)
    super
    @paths[node.name] = params_path(node.value)
  end

  def visit_singleton_class_node(node)
    @singleton += 1
    with_visibility(:public) { super }
  ensure
    @singleton -= 1
  end

  def visit_lambda_node(node) = without_macros { with_paths(@paths.except(*node.locals)) { super } }

  def visit_def_node(node)
    singleton = !node.receiver.nil? || @singleton.positive? || @on_instance
    if @test_file && !singleton && node.name.to_s.start_with?("test_")
      key = [@owners.join("::"), @described, node.name]
      @tests.delete(@test_defs[key])
      @test_defs[key] = add_test(node.name.to_s.delete_prefix("test_").tr("_", " "), node).last
    else
      action = @in_class && !singleton && @visibility == :public && node.name != :initialize
      @methods << { owner: @owners.join("::"), name: node.name.to_s, singleton:, action:, line: node.location.start_line, params: params_of(node.parameters) }
    end
    base = node.parameters&.requireds&.first if singleton && %i[included prepended extended inherited].include?(node.name)
    is_included = node.name == :included
    @hooked << @owners.join("::") if base && is_included
    base ? with_hook(is_included ? 0 : @singleton, { base.slice => {}, **(node.name == :inherited ? { "self" => {} } : {}) }, @declaring && is_included) { with_paths({}) { super } } : without_macros { with_paths({}) { with_described(nil) { super } } }
  end

  def visit_call_node(node)
    args = node.arguments&.arguments || []
    receiver = node.receiver&.slice || "self"
    return with_hook(@singleton, @option_mergers.merge("self" => {}, **receivers_of(node.block, {})), borrowed: @borrowed || !@declaring, on_instance: node.name.start_with?("instance")) { super } if %i[class_eval class_exec module_eval module_exec instance_eval instance_exec].include?(node.name) && receiver != "self" && @option_mergers.key?(receiver)

    mark_owner(node, args) if @owners.any? && @singleton.zero? && owner?(receiver)
    @filters.concat(filters_of(node, args)) if @macros.include?(node.name) && @option_mergers.key?(receiver)
    @filters.concat(defaults_of(node, args)) if node.name == :default
    @filters << valued(node, "", text(args.first)) if STREAMS.include?(node.name) && args.any?
    @permits.concat(permits_of(node, args)) if %i[permit expect].include?(node.name)
    inherited = @option_mergers[receiver] if @declaring && @singleton.zero?
    if inherited && StateMachine.opens?(node)
      @models[@owners.join("::")] << StateMachine.new(node).row
      return without_macros { super }
    end
    if inherited && MacroCall.match?(node.name)
      rows = MacroCall.new(node, inherited).rows
      rows.each { |row| row[:hook] = true } if @in_hook && node.name == :include
      @models[@owners.join("::")].concat(rows)
      add_scope(node, args.first) if node.receiver && node.name == :scope && args.first.is_a?(Prism::SymbolNode)
      return without_macros { visit_listed_call(node, args) { super } }
    end
    if @option_mergers.key?(receiver) && node.name == :with_options && node.block.is_a?(Prism::BlockNode)
      options = MacroCall.new(node, @option_mergers[receiver]).merged_options
      return with_hook(@singleton, @option_mergers.merge(receivers_of(node.block, options)), @declaring, @in_hook) { super }
    end
    visit_listed_call(node, args) { super }
  end

  private

  def add_test(name, node, **rest)
    path = [*(@described&.map { |title| title[:name] } || @owners.last&.split("::")&.last), name]
    @tests << { name:, line: node.location.start_line, path:, **rest }
  end

  def add_example(node, title) = @tests << { **title, line: node.location.start_line, groups: @described }

  def with_described(titles)
    saved = @described
    @described = titles
    yield
  ensure
    @described = saved
  end

  def fold_class_methods
    @owned.keys.grep(/::ClassMethods\z/).each do |owner|
      concern = owner.delete_suffix("::ClassMethods")
      next unless @owned.dig(concern, :concern) && !@owned[owner][:class]

      @methods.each { |m| m.merge!(owner: concern, singleton: true, class_method: true, action: false) if m[:owner] == owner }
      @owned.delete(owner)
      @models.delete(owner)
    end
  end

  def params_of(list)
    return [] if list.nil?

    [
      *list.requireds.map { |node| required(node) },
      *list.optionals.map { |node| { kind: "opt", name: node.name, default: MacroCall.literal(node.value) } },
      *(list.rest.is_a?(Prism::RestParameterNode) ? [{ kind: "rest", name: list.rest.name }] : []),
      *list.posts.map { |node| required(node) },
      *list.keywords.map do |node|
        next { kind: "keyreq", name: node.name } if node.is_a?(Prism::RequiredKeywordParameterNode)

        { kind: "key", name: node.name, default: MacroCall.literal(node.value) }
      end,
      *keyword_rest_of(list.keyword_rest),
      *(list.block ? [{ kind: "block", name: list.block.name }] : [])
    ]
  end

  def required(node)
    return { kind: "req", name: node.name } if node.is_a?(Prism::RequiredParameterNode)

    names = node.lefts.grep(Prism::RequiredParameterNode).map(&:name)
    is_flat = node.rest.nil? && node.rights.empty? && names.size == node.lefts.size
    { kind: "req", name: nil, **(is_flat ? { names: } : {}) }
  end

  def keyword_rest_of(node)
    return [{ kind: "rest", name: nil }] if node.is_a?(Prism::ForwardingParameterNode)

    node.is_a?(Prism::KeywordRestParameterNode) ? [{ kind: "keyrest", name: node.name }] : []
  end

  def visit_listed_call(node, args)
    if node.receiver.nil?
      first = args.first
      case node.name
      when :public, :protected, :private
        return with_visibility(node.name) { yield } if first.is_a?(Prism::DefNode)

        args.empty? ? @visibility = node.name : set_visibility(node.name, args)
      when :test
        case first
        when Prism::StringNode
          add_test(first.unescaped, node)
        when Prism::InterpolatedStringNode
          add_test(first.slice[1...-1], node, interpolated: true)
        end
      when :describe
        return with_described([*@described, title(args)]) { yield } if @test_file && node.block.is_a?(Prism::BlockNode)
      when :it, :specify
        block = node.block if node.block.is_a?(Prism::BlockNode)
        add_example(node, args.empty? ? code(block.body) : title(args.take(1))) if @test_file && @described && (block || args.any?)
      when :scope
        add_scope(node, first) if first.is_a?(Prism::SymbolNode) && @level != "routes"
      when :included
        return yield if node.block.nil?

        return with_hook(@singleton, @option_mergers.merge(receivers_of(node.block, @option_mergers["self"] || {}))) { yield }
      when :class_methods
        @singleton += 1
        seen = @methods.size
        begin
          return yield
        ensure
          @singleton -= 1
          @methods.drop(seen).each { |method| method[:class_method] = true }
        end
      end
    end
    yield
  end

  def add_scope(node, name)
    @methods << { owner: @owners.join("::"), name: name.unescaped, singleton: true, scope: true, line: node.location.start_line }
  end

  def with_hook(singleton, option_mergers, declaring = @declaring, in_hook = true, borrowed: @borrowed, on_instance: @on_instance)
    saved = [@singleton, @option_mergers, @declaring, @in_hook, @borrowed, @on_instance]
    @singleton, @option_mergers, @declaring, @in_hook, @borrowed, @on_instance = singleton, option_mergers, declaring, in_hook, borrowed, on_instance
    yield
  ensure
    @singleton, @option_mergers, @declaring, @in_hook, @borrowed, @on_instance = saved
  end

  def receivers_of(block, options)
    names =
      case parameters = block.is_a?(Prism::BlockNode) ? block.parameters : nil
      when nil then ["self"]
      when Prism::BlockParametersNode then [parameters.parameters&.requireds&.first&.slice]
      else %w[_1 it]
      end
    names.to_h { |name| [name, options] }
  end

  def without_macros
    saved = @declaring
    @declaring = false
    yield
  ensure
    @declaring = saved
  end

  def with_paths(paths)
    saved = @paths
    @paths = paths
    yield
  ensure
    @paths = saved
  end

  def with_owner(node, in_class, superclass = nil)
    @owners.push(node.constant_path.slice)
    @owned[@owners.join("::")] ||= { class: in_class, superclass:, abstract: false, line: node.location.start_line, namespace: true }
    @owned[@owners.join("::")][:namespace] &&= superclass.nil? && namespace?(node.body, in_class)
    mixins = in_class ? mixins_of(node.body) : []
    (@owned[@owners.join("::")][:mixins] ||= []).concat(mixins) if mixins.any?
    machines = in_class && !@model_file && !@test_file ? machines_of(node.body) : []
    (@machines[@owners.join("::")] ||= []).concat(machines) if machines.any?
    saved = [@singleton, @in_class, @declaring, @on_instance]
    @singleton = 0
    @on_instance = false
    @in_class = in_class
    @declaring = @model_file || @declared.any? || (!in_class && !@test_file)
    @models[@owners.join("::")] ||= [] if @declaring
    described = [{ name: @owners.last.split("::").last, interpolated: false }] if in_class
    with_visibility(:public) { with_described(described) { yield } }
  ensure
    @singleton, @in_class, @declaring, @on_instance = saved
    @owners.pop
  end

  def mixins_of(body, in_singleton: false, nested: false)
    return [] unless body

    nodes = body.is_a?(Prism::StatementsNode) ? body.body : [body]
    nodes.flat_map do |node|
      case node
      when Prism::DefNode, Prism::ClassNode, Prism::ModuleNode, Prism::LambdaNode then []
      when Prism::SingletonClassNode
        node.expression.is_a?(Prism::SelfNode) && !in_singleton ? mixins_of(node.body, in_singleton: true, nested:) : []
      else
        next mixin(node, in_singleton, nested) if mixin?(node, in_singleton)
        next [] if node.is_a?(Prism::CallNode) && elsewhere?(node)

        node.compact_child_nodes.flat_map { |child| mixins_of(child, in_singleton:, nested: true) }
      end
    end
  end

  def machines_of(node)
    case node
    when nil, Prism::DefNode, Prism::ClassNode, Prism::ModuleNode, Prism::SingletonClassNode, Prism::LambdaNode then return []
    when Prism::CallNode
      return [] if elsewhere?(node)
      return [StateMachine.new(node).row] if StateMachine.opens?(node) && [NilClass, Prism::SelfNode].include?(node.receiver.class)
    end
    node.compact_child_nodes.flat_map { |child| machines_of(child) }
  end

  def elsewhere?(node)
    return true if %i[new included class_methods].include?(node.name)

    ![NilClass, Prism::SelfNode].include?(node.receiver.class) && /\A(define|(class|module|instance)_(eval|exec))\z/.match?(node.name)
  end

  def mixin?(node, in_singleton)
    macros = @model_file && !in_singleton ? %i[extend] : %i[include extend]
    node.is_a?(Prism::CallNode) && macros.include?(node.name) && node.arguments && [NilClass, Prism::SelfNode].include?(node.receiver.class)
  end

  def mixin(node, in_singleton, nested)
    macro = in_singleton ? :extend : node.name
    unwritten = nested || (in_singleton && node.name == :extend)
    source = { source: node.slice.lines.first.strip } if unwritten
    [{ macro:, names: node.arguments.arguments.map { |arg| arg.slice.lines.first.strip }, line: node.location.start_line, **source.to_h }]
  end

  def namespace?(body, in_class)
    held = in_class ? [Prism::ClassNode, Prism::ModuleNode] : [Prism::ClassNode, Prism::ModuleNode, Prism::ConstantWriteNode]
    body.is_a?(Prism::StatementsNode) && body.body.all? { |node| held.include?(node.class) || (node.is_a?(Prism::CallNode) && node.receiver.nil? && declares_constants?(node)) }
  end

  def declares_constants?(node)
    return node.arguments&.slice == "ActiveSupport::Autoload" if node.name == :extend
    return namespace?(node.block.body, false) if node.name == :eager_autoload && node.block.is_a?(Prism::BlockNode)

    %i[autoload private_constant].include?(node.name)
  end

  def owner?(receiver)
    return !@borrowed if receiver == "self"

    (@declaring && @option_mergers.key?(receiver)) || [@owners.last, @owners.join("::")].include?(receiver.delete_prefix("::"))
  end

  def mark_owner(node, args)
    owned = @owned[@owners.join("::")]
    owned[:abstract] = "primary" if node.name == :primary_abstract_class
    owned[:concern] = true if node.name == :extend && args.any? { |arg| arg.slice.delete_prefix("::") == "ActiveSupport::Concern" }
    owned[:table] = literal(args.first) || "" if node.name == :table_name=
    owned[:abstract] ||= node.name == :abstract_class= && args.first.is_a?(Prism::TrueNode)
  end

  def with_visibility(visibility)
    saved = @visibility
    @visibility = visibility
    yield
  ensure
    @visibility = saved
  end

  def set_visibility(visibility, args)
    names = args.flat_map { |arg| literals(arg) || [] }
    @methods.each do |m|
      next if m[:singleton] || m[:owner] != @owners.join("::") || !names.include?(m[:name])

      m[:action] = @in_class && visibility == :public
    end
  end

  def literal(node)
    node.unescaped if node.is_a?(Prism::SymbolNode) || node.is_a?(Prism::StringNode)
  end

  def literals(node)
    names = node.is_a?(Prism::ArrayNode) ? node.elements.map { |e| literal(e) } : [literal(node)]
    names unless names.include?(nil)
  end

  def scalar(node)
    case node
    when Prism::IntegerNode, Prism::FloatNode then (node.value == node.value.to_i ? node.value.to_i : node.value).to_s
    when Prism::TrueNode, Prism::FalseNode, Prism::NilNode then node.slice
    else literal(node)
    end
  end

  def scalars(node)
    names = node.is_a?(Prism::ArrayNode) ? node.elements.map { |e| scalar(e) } : [scalar(node)]
    names unless names.include?(nil)
  end

  def text(node)
    return node.parts.map { |part| part.is_a?(Prism::StringNode) ? part.unescaped : "…" }.join if node.is_a?(Prism::InterpolatedStringNode)

    scalar(node) || "…"
  end

  def valued(node, name, value) = { macro: node.name.to_s, name:, value:, conditions: {}, line: node.location.start_line, owner: @owners.join("::") }

  def defaults_of(node, args)
    pairs = args.grep(Prism::KeywordHashNode) + args.grep(Prism::HashNode)
    pairs.flat_map(&:elements).map do |pair|
      key = literal(pair.key) if pair.is_a?(Prism::AssocNode)
      key ? valued(node, key, text(pair.value)) : valued(node, "**", "…")
    end
  end

  def filters_of(node, args)
    options, callbacks = args.partition { |arg| arg.is_a?(Prism::KeywordHashNode) || arg.is_a?(Prism::HashNode) }
    names = callbacks.map { |arg| callback(arg) }
    names << "{ }" if node.block
    names << "" if names.empty?
    conditions = options.flat_map(&:elements).each_with_object({}) do |pair, all|
      if pair.is_a?(Prism::AssocSplatNode)
        all["**"] = nil
      elsif CONDITIONS.include?(key = literal(pair.key))
        all[key] = scalars(pair.value)
      end
    end
    names.map { |name| { macro: node.name.to_s, name:, conditions:, line: node.location.start_line, owner: @owners.join("::") } }
  end

  def callback(arg)
    arg = arg.receiver if arg.is_a?(Prism::CallNode) && arg.name == :new && arg.receiver
    case arg
    when Prism::SymbolNode, Prism::StringNode then ":#{arg.unescaped}"
    when Prism::ConstantReadNode, Prism::ConstantPathNode then arg.slice
    when Prism::SplatNode then "*"
    else scalar(arg) || "{ }"
    end
  end

  def permits_of(node, args)
    path = params_path(node.receiver)
    return [] if path.nil? && node.name == :expect

    filters = args.flat_map { |arg| arg.is_a?(Prism::ArrayNode) ? arg.elements : [arg] }
    permitted(path || "*", filters).map { |name| { name:, line: node.location.start_line } }
  end

  def params_path(node)
    return @paths[node.name] if node.is_a?(Prism::LocalVariableReadNode)
    return unless node.is_a?(Prism::CallNode)
    return "" if node.name == :params && node.arguments.nil?
    return unless PARAMS_READERS.include?(node.name) && (base = params_path(node.receiver))

    names = node.name == :dig ? node.arguments&.arguments.to_a : [node.arguments&.arguments&.first]
    names.map { |arg| literal(arg) }.reduce(base) { |path, name| name ? nest(path, name) : (return) }
  end

  def nest(path, name) = path.empty? ? name : "#{path}[#{name}]"

  def permitted(path, filters)
    filters.flat_map do |filter|
      case filter
      when Prism::SymbolNode, Prism::StringNode then [nest(path, filter.unescaped)]
      when Prism::ArrayNode then permitted("#{path}[]", filter.elements)
      when Prism::HashNode, Prism::KeywordHashNode
        filter.elements.flat_map do |pair|
          name = pair.is_a?(Prism::AssocNode) && literal(pair.key)
          name ? permitted_value(nest(path, name), pair.value) : [nest(path, "*")]
        end
      else [nest(path, "*")]
      end
    end
  end

  def permitted_value(path, value)
    return permitted(path, [value]) unless value.is_a?(Prism::ArrayNode) || value.is_a?(Prism::HashNode)
    return ["#{path}#{value.is_a?(Prism::ArrayNode) ? "[]" : "{}"}"] if value.elements.empty?

    permitted(path, value.is_a?(Prism::ArrayNode) ? value.elements : [value])
  end
end

class RakeVisitor < AppVisitor
  TASKS = %i[task multitask].freeze

  def extracted = { **super, tasks: @tasks }

  def initialize(...)
    super
    @tasks = []
    @spaces = []
    @in_def = false
  end

  def visit_def_node(node)
    saved = @in_def
    @in_def = true
    super
  ensure
    @in_def = saved
  end

  def visit_call_node(node)
    first = node.arguments&.arguments&.first
    is_defined = node.name == :define_task && node.receiver&.slice&.match?(/\A(?:::)?Rake::(?:Multi)?Task\z/)
    return super if @in_def || !(is_defined || node.receiver.nil? || node.receiver.is_a?(Prism::SelfNode))

    @desc = literal(first) || false if first && node.name == :desc
    @desc = nil if %i[file file_create directory].include?(node.name)
    add_task(node, first) if first && (is_defined || TASKS.include?(node.name))
    return super unless node.name == :namespace && node.block.is_a?(Prism::BlockNode)

    begin
      @spaces.push(first && literal(first))
      super
    ensure
      @spaces.pop
    end
  end

  private

  def add_task(node, first)
    *rest, last = node.arguments.arguments.drop(1)
    hash = [first, last].find { |arg| arg.is_a?(Prism::KeywordHashNode) || arg.is_a?(Prism::HashNode) }
    rest << last if last && last != hash
    order_only, given = (hash&.elements || []).grep(Prism::AssocNode).partition { |pair| pair.key.slice.match?(/\A:?order_only:?\z/) }.map(&:first)
    named = given&.key
    first, named = named, nil if first == hash && given
    path = [*@spaces, literal(first)]
    name = path.join(":") unless path.include?(nil)
    @tasks << {
      name:, line: node.location.start_line, source: node.slice.lines.first.strip, spaces: @spaces.dup, task: path.last,
      multi: node.name == :multitask || node.receiver&.slice.to_s.end_with?("MultiTask"), block: !node.block.nil?, desc: @desc,
      args: names(named ? [named] : rest), prerequisites: names([given&.value].compact), order_only: names([order_only&.value].compact)
    }
    @desc = nil
  end

  def names(nodes) = nodes.flat_map { |node| node.is_a?(Prism::ArrayNode) ? names(node.elements) : [literal(node)] }
end

# Reads a schema.rb as the calls its `define` block makes, arguments as
# literals, in the shape parseSchemaDefinition gives db/schema.ts.
class SchemaVisitor < Prism::Visitor
  def extracted = { methods: [], tests: [], models: {}, schema: @schema }

  def visit_call_node(node)
    return super unless @schema.nil? && node.name == :define && node.block.is_a?(Prism::BlockNode)

    receiver = node.receiver
    version = receiver.arguments&.arguments&.first if receiver.is_a?(Prism::CallNode) && receiver.name == :[]
    info = node.arguments&.arguments&.first
    @schema = { schemaVersion: version&.slice, info: info ? literal(info) : {}, statements: statements(node.block) }
  end

  private

  def statements(block)
    return [{ call: nil, args: [block.body.slice], line: block.body.location.start_line }] if block.body.is_a?(Prism::BeginNode)

    param = block.parameters&.parameters&.requireds&.first&.name if block.parameters.is_a?(Prism::BlockParametersNode)
    (block.body&.body || []).map { |node| statement(node, param) }
  end

  def statement(node, param)
    line = node.location.start_line
    on_param = node.is_a?(Prism::CallNode) && node.receiver.is_a?(Prism::LocalVariableReadNode) && node.receiver.name == param
    unless node.is_a?(Prism::CallNode) && (param ? on_param : node.receiver.nil?) && !node.block.is_a?(Prism::BlockArgumentNode)
      return { call: nil, args: [node.slice], line: }
    end

    args = (node.arguments&.arguments || []).map { |arg| literal(arg) }
    call = { call: node.name.to_s, args:, line: }
    call[:body] = statements(node.block) if node.block.is_a?(Prism::BlockNode)
    call
  end

  def literal(node)
    case node
    when Prism::StringNode, Prism::SymbolNode then text(node.unescaped)
    when Prism::InterpolatedStringNode
      node.parts.all?(Prism::StringNode) ? text(node.parts.map(&:unescaped).join) : { "$code" => node.slice }
    when Prism::RangeNode
      { "$range" => [*[node.left, node.right].map { |bound| bound && literal(bound) }, node.exclude_end?] }
    when Prism::IntegerNode then node.value.abs < 2**53 ? node.value : { "$code" => node.value.to_s }
    when Prism::FloatNode then node.value
    when Prism::TrueNode then true
    when Prism::FalseNode then false
    when Prism::NilNode then nil
    when Prism::ArrayNode then node.elements.map { |element| literal(element) }
    when Prism::HashNode, Prism::KeywordHashNode
      node.elements.to_h do |element|
        key = literal(element.key) if element.is_a?(Prism::AssocNode)
        key.is_a?(String) ? [key, literal(element.value)] : ["$code", element.slice]
      end
    when Prism::LambdaNode
      body = node.body&.body || []
      body.one? ? { "$lambda" => literal(body.first) } : { "$code" => node.slice }
    else
      { "$code" => node.slice.sub(/\A(-?)(?:::)?Float::(INFINITY|NAN)\z/) { "#{$1}#{$2 == "NAN" ? "NaN" : "Infinity"}" } }
    end
  end

  def text(string) = string.valid_encoding? ? string : { "$bytes" => string.bytes }
end

class MigrationVisitor < SchemaVisitor
  BODIES = %i[change up down].freeze
  IGNORED = [Prism::ClassNode, Prism::ModuleNode, Prism::ConstantWriteNode].freeze

  def extracted = { methods: [], tests: [], migration: @migration }

  def visit_class_node(node)
    return if @migration && @migration[:version]

    line = node.location.start_line
    version = version_of(node.superclass)
    @migration = { name: node.constant_path.slice, version:, bodies: {}, unread: version ? nil : line }.compact
    children = node.body.is_a?(Prism::StatementsNode) ? node.body.body : [node.body].compact
    @helpers = children.grep(Prism::DefNode).map(&:name) - BODIES
    children.each { |child| read_child(child, child.location.start_line) }
  end

  private

  def version_of(superclass)
    return unless superclass.is_a?(Prism::CallNode) && superclass.name == :[]

    superclass.arguments&.arguments&.first&.slice if superclass.receiver.slice.match?(/\A(::)?ActiveRecord::Migration\z/)
  end

  def read_child(node, line)
    return if IGNORED.include?(node.class)

    if node.is_a?(Prism::DefNode)
      @migration[:bodies][node.name] = { line:, statements: statements(node) } if BODIES.include?(node.name)
    elsif node.is_a?(Prism::CallNode) && node.receiver.nil? && node.arguments.nil?
      return if %i[private protected public].include?(node.name)

      node.name == :disable_ddl_transaction! ? @migration[:disableDdlTransaction] = true : @migration[:unread] ||= line
    else
      @migration[:unread] ||= line
    end
  end

  def statement(node, param)
    return super unless node.is_a?(Prism::CallNode) && node.receiver.nil? && @helpers.include?(node.name)

    { call: nil, args: [node.slice], line: node.location.start_line }
  end
end

class DatabaseReader
  Erb = Struct.new(:line)
  TAG = /<%(?!%)([-=#])?(.*?)-?%>/m
  VALUE = "\uE000"
  NEWLINE = "\uE001"
  OPENS = /\A\s*(if|unless|case|while|until|for|begin)\b|(\bdo|\{)\s*(\|[^|]*\|)?\s*\z/
  CLOSES = /\A\s*(end\b|\})/
  KEYS = %w[migrations_paths schema_dump schema_format replica database_tasks].freeze
  FORMATS = { "ruby" => "schema.rb", "sql" => "structure.sql" }.freeze

  def initialize(source)
    @anchors = {}
    @optional = {}.compare_by_identity
    @conditional = []
    @source = without_erb(source)
  end

  def extracted
    document = Psych.parse(@source)
    config = read(document.children.first) if document
    { methods: [], tests: [], environments: config.is_a?(Hash) ? environments(config) : {} }
  rescue Psych::Exception => error
    { methods: [], tests: [], environments: error.message.delete_prefix("(<unknown>): ").tr(VALUE, "…") }
  end

  private

  def without_erb(source)
    opened = []
    text = source.gsub(TAG) do |tag|
      mark, code = $1, $2
      line = $`.count("\n") + 1
      if mark.nil? || mark == "-"
        @conditional << (opened.pop..line) if code.match?(CLOSES) && opened.any?
        opened << line if code.match?(OPENS)
      end
      "#{VALUE if mark == "="}#{NEWLINE * tag.count("\n")}"
    end
    text.gsub(/.*#{NEWLINE}.*/) { |line| line.delete(NEWLINE) + "\n" * line.count(NEWLINE) }
  end

  def conditional?(node) = @conditional.any? { |lines| lines.cover?(node.start_line + 1) }

  def read(node)
    return @anchors[node.anchor] if node.is_a?(Psych::Nodes::Alias)

    value =
      case node
      when Psych::Nodes::Mapping then mapping(node)
      when Psych::Nodes::Sequence
        values = node.children.map { |child| read(child) }
        values.grep(Erb).first || values
      else scalar(node)
      end
    value = Erb.new(node.start_line + 1) if conditional?(node) && !value.is_a?(Hash)
    @anchors[node.anchor] = value if node.anchor
    value
  end

  def scalar(node) = node.value.include?(VALUE) ? Erb.new(node.start_line + 1) : node.to_ruby

  def mapping(node)
    node.children.each_slice(2).with_object({}) do |(key, child), hash|
      name = scalar(key) if key.is_a?(Psych::Nodes::Scalar)
      value = read(child)
      if name != "<<"
        @optional[value = value.dup] = key.start_line + 1 if value.is_a?(Hash) && conditional?(key)
        next hash[name.is_a?(Erb) ? name : name.to_s] = value
      end

      [value].flatten.grep(Hash).reverse_each do |merged|
        merged = merged.transform_values { |v| v.is_a?(Hash) ? v : Erb.new(child.start_line + 1) } if conditional?(child)
        hash.merge!(merged)
      end
    end
  end

  def tiered?(config) = config.is_a?(Hash) && config.values.all?(Hash)

  def environments(config)
    shared = config.delete("shared")
    shared = {} unless shared.is_a?(Hash)
    config.to_h do |environment, settings|
      databases =
        if tiered?(settings)
          settings.to_h { |name, own| [name, (tiered?(shared) ? shared[name] || {} : shared).merge(own)] }
        else
          { "primary" => (tiered?(shared) ? {} : shared).merge(settings.is_a?(Hash) ? settings : {}) }
        end
      own = tiered?(settings) ? settings : { "primary" => settings }
      rows = databases.map.with_index do |(name, config), i|
        database(name, config, name == "primary" || i.zero?, @optional[own[name]])
      end
      [environment.is_a?(Erb) ? "" : environment, rows.compact]
    end
  end

  def database(name, config, primary, optional)
    return { name: "", primary:, migrationsPaths: [], dumps: [], given: [], erb: { name: name.line } } if name.is_a?(Erb)

    erb = config.slice(*KEYS).select { |_, value| value.is_a?(Erb) }.transform_values(&:line)
    given = optional ? [] : ["database", *config.slice(*KEYS).keys] - erb.keys
    config = config.except(*erb.keys)
    return if config["replica"] || !config.fetch("database_tasks", true)

    return { name:, primary:, migrationsPaths: [], dumps: [], given:, erb: { **erb, database: optional } } if optional

    paths = erb.key?("migrations_paths") ? [] : Array(config["migrations_paths"] || "db/migrate")
    dumps = erb.key?("schema_dump") ? [] : dumps(name, config, primary)
    adapter = [config["url"].to_s[/\A(?!jdbc:|https?:)\w+/], config["adapter"]].grep(String).first
    { name:, primary:, adapter:, migrationsPaths: paths.map { |path| Pathname(path.to_s).cleanpath.to_s }, dumps:, given:, erb: }.compact
  end

  def dumps(name, config, primary)
    if config.key?("schema_dump")
      file = config["schema_dump"]&.to_s
      return [] if file.nil? || config["schema_dump"] == false

      return [File.dirname(file) == "db" ? file : File.join("db", file)]
    end
    formats = config.key?("schema_format") ? FORMATS.slice(config["schema_format"].to_s) : FORMATS
    formats.values.map { |file| "db/#{"#{name}_" unless primary}#{file}" }
  end
end

class ConfigVisitor < Prism::Visitor
  APPENDS = %i[<< push concat unshift prepend].freeze
  APPLICATION = /\A(::)?Rails\.application\z|(\A|::)Application\z|\A(self|app)\z/

  def extracted = { methods: [], tests: [], settings: @settings, loadDefaults: @load_defaults }

  def initialize
    super
    @settings = []
    @load_defaults = nil
    @paths = {}
  end

  def visit_def_node(_node) = nil

  def visit_block_node(node)
    saved = @paths
    @paths = saved.except(*node.locals)
    super
  ensure
    @paths = saved
  end

  def visit_local_variable_write_node(node)
    @paths[node.name] = path_of(node.value)
    super
  end

  def visit_call_node(node)
    if node.name.match?(/\A\w+=\z/)
      add(node, [node.receiver, node.name.to_s.delete_suffix("=")], MacroCall.new(node).value)
    elsif APPENDS.include?(node.name) || node.name == :[]=
      add(node, [node.receiver])
    elsif node.name == :load_defaults && path_of(node.receiver) == []
      version = node.arguments&.arguments&.first
      is_number = version.is_a?(Prism::FloatNode) || version.is_a?(Prism::IntegerNode)
      @load_defaults = is_number ? version.slice : version.is_a?(Prism::StringNode) ? version.unescaped : MacroCall::NON_LITERAL
    end
    super
  end

  %i[operator or and].each do |kind|
    define_method(:"visit_call_#{kind}_write_node") do |node|
      add(node, [node.receiver, node.read_name.to_s])
      visit_child_nodes(node)
    end
    define_method(:"visit_index_#{kind}_write_node") do |node|
      add(node, [node.receiver])
      visit_child_nodes(node)
    end
  end

  private

  def add(node, (receiver, *name), value = MacroCall::NON_LITERAL)
    path = path_of(receiver)
    @settings << { name: [*path, *name].join("."), value:, line: node.location.start_line } if path && (path + name).any?
  end

  def path_of(node)
    return @paths[node.name] if node.is_a?(Prism::LocalVariableReadNode)
    return if !node.is_a?(Prism::CallNode) || node.arguments || node.block
    return [] if node.name == :config && (node.receiver.nil? || node.receiver.slice.match?(APPLICATION))
    return [] if node.name == :configuration && node.receiver&.slice == "Rails"

    path = path_of(node.receiver)
    path && [*path, node.name.to_s]
  end
end

class SpecVisitor < Prism::Visitor
  include Titles

  GROUPS = %i[
    describe context feature example_group fdescribe fcontext ffeature xdescribe xcontext xfeature
  ].freeze
  EXAMPLES = %i[
    it specify example scenario fit fspecify fexample fscenario focus
    xit xspecify xexample xscenario skip pending
  ].freeze
  SHARED = %i[shared_examples shared_examples_for shared_context].freeze
  INCLUDES = {
    it_behaves_like: "behaves like", it_should_behave_like: "it should behave like",
    include_examples: nil, include_context: nil
  }.freeze
  HOOKS = %i[before after around let let! subject subject! background given given!].freeze

  def extracted = { methods: [], tests: @tests, shared: @shared }

  def initialize
    super
    @groups = []
    @tests = []
    @shared = []
  end

  def visit_def_node(_node) = nil

  def visit_call_node(node)
    return super unless node.receiver.nil? || node.receiver.slice.match?(/\A(::)?RSpec\z/)

    args = node.arguments&.arguments || []
    block = node.block if node.block.is_a?(Prism::BlockNode)
    case node.name
    when *HOOKS then nil
    when *GROUPS then block ? with_group(title(args)) { visit(block) } : super
    when *SHARED then block && args.any? ? define_shared(title(args.take(1)), block) : super
    when *INCLUDES.keys then args.any? ? add_shared(node, title(args.take(1)), block) : super
    when :its then block && args.any? ? with_group(title(args)) { add(node, code(block.body)) } : super
    when *EXAMPLES
      return super unless block || (args.any? && !%i[skip pending focus].include?(node.name))

      described = title(args.take(1))
      add(node, described[:name].empty? ? code(block&.body) : described)
    else super
    end
  end

  private

  def add(node, title, **rest) = @tests << { **title, line: node.location.start_line, groups: @groups, **rest }

  def with_group(title)
    saved = @groups
    @groups = [*saved, title]
    yield
  ensure
    @groups = saved
  end

  def define_shared(title, block)
    saved = [@groups, @tests]
    @groups = []
    @tests = []
    visit(block)
    @shared << { name: title[:name], groups: saved.first, tests: @tests } unless title[:interpolated]
  ensure
    @groups, @tests = saved
  end

  def add_shared(node, title, block)
    label = INCLUDES[node.name]
    is_context = node.name == :include_context
    group = label ? { **title, name: "#{label} #{title[:name]}" } : { name: "", interpolated: false }
    with_group(group) do
      add(node, interpolation("#{node.name} #{title[:name]}"), includes: title[:interpolated] ? nil : title[:name], context: is_context)
      visit(block)
    end
  end
end

class RoutesVisitor < Prism::Visitor
  DRAWS = %i[
    get post put patch delete options connect match root resources resource mount direct resolve
    draw concerns devise_for
  ].freeze
  LOADS = %i[require require_relative load].freeze
  DECLARES = /::(?:Constant\w*Write|Def|Class|Module|Nil)Node\z/
  ASSIGNS = /::(?:MultiWrite|(?:Local|Instance)Variable\w*Write)Node\z/
  BRANCHES = /::(?:Statements|If|Unless|Else|Case|CaseMatch|When|In|Begin|Rescue|Ensure)Node\z/

  def extracted = { methods: [], tests: [], routes: @routes }

  def visit_program_node(node)
    sets = node.statements.body.select { |statement| statement.slice.match?(/\broutes\.(draw|append|prepend)\b/) }
    @routes = sets.empty? ? calls(node.statements) : sets.flat_map { |set| draw?(set) ? calls(set.block.body) : [call(set)] }
  end

  private

  def draw?(node) = node.is_a?(Prism::CallNode) && node.name == :draw && node.block.is_a?(Prism::BlockNode)

  def calls(body) = (body.is_a?(Prism::StatementsNode) ? body.body : [body].compact).reject { |node| declares?(node) }.map { |node| call(node) }

  def declares?(node)
    case node.class.name
    when DECLARES then true
    when ASSIGNS then draws(node).zero?
    when /::(?:And|Or)Node\z/ then draws(node).zero? && declares?(node.right)
    when /::StatementsNode\z/ then node.body.all? { |statement| declares?(statement) }
    when BRANCHES then node.compact_child_nodes.all? { |child| !child.class.name.match?(BRANCHES) || declares?(child) }
    else own_call?(node) && LOADS.include?(node.name)
    end
  end

  def own_call?(node) = node.is_a?(Prism::CallNode) && (node.receiver.nil? || node.receiver.is_a?(Prism::SelfNode))

  def on_param?(node)
    receiver = node.receiver if node.is_a?(Prism::CallNode)
    receiver&.slice == "it" || (receiver.is_a?(Prism::LocalVariableReadNode) && @params.include?(receiver.name))
  end

  def draws(node) = ((own_call?(node) || on_param?(node)) && node.arguments && DRAWS.include?(node.name) ? 1 : 0) + inside(node)
  def inside(node) = with_params(node) { node.compact_child_nodes.sum { |child| draws(child) } }

  def with_params(node)
    saved = @params ||= []
    given = node.parameters if node.is_a?(Prism::BlockNode) || node.is_a?(Prism::LambdaNode)
    @params = [] if node.is_a?(Prism::DefNode)
    @params += names(given.parameters) if given.is_a?(Prism::BlockParametersNode)
    @params += (1..given.maximum).map { |i| :"_#{i}" } if given.is_a?(Prism::NumberedParametersNode)
    yield
  ensure
    @params = saved
  end

  def names(node)
    return [] if node.nil?

    [*(node.name if node.class.name.end_with?("ParameterNode") && node.respond_to?(:name))].compact + node.compact_child_nodes.flat_map { |child| names(child) }
  end

  def call(node)
    is_plain = own_call?(node) && !node.block.is_a?(Prism::BlockNode)
    counts = { draws: draws(node), **(is_plain ? {} : { inside: inside(node) }) }
    read = { line: node.location.start_line, source: node.slice.lines.first.strip, args: [], **counts }
    return read if !own_call?(node) || node.block.is_a?(Prism::BlockArgumentNode)

    block = { body: with_params(node.block) { calls(node.block.body) } } if node.block
    { **read, call: node.name, args: values(node.arguments&.arguments), **block.to_h }
  end

  def values(nodes) = (nodes || []).map { |node| value(node) }

  def value(node)
    case node
    when Prism::SymbolNode then { sym: node.unescaped }
    when Prism::StringNode then node.unescaped
    when Prism::IntegerNode, Prism::FloatNode then node.value
    when Prism::TrueNode, Prism::FalseNode then node.is_a?(Prism::TrueNode)
    when Prism::NilNode then nil
    when Prism::ArrayNode then values(node.elements)
    when Prism::RegularExpressionNode then { regexp: node.unescaped }
    when Prism::HashNode, Prism::KeywordHashNode
      { hash: node.elements.map { |pair| pair.is_a?(Prism::AssocNode) ? [value(pair.key), value(pair.value)] : [{ code: pair.slice }, nil] } }
    else
      redirect = node.is_a?(Prism::CallNode) && node.name == :redirect && node.receiver.nil? && node.block.nil?
      redirect ? { redirect: values(node.arguments&.arguments) } : { code: node.slice }
    end
  end
end

# Reads the fields of each T::Struct and the values of each T::Enum of a file,
# which Sorbet.strip takes out of what the other visitors read.
class SorbetData < Prism::Visitor
  SCALARS = {
    "String" => "string", "Symbol" => "string", "Integer" => "number", "Float" => "number", "Numeric" => "number",
    "T::Boolean" => "boolean", "TrueClass" => "boolean", "FalseClass" => "boolean", "NilClass" => "null"
  }.freeze

  def self.read(source) = source.match?(/\bT::\w*(?:Struct|Enum)\b/) || Sorbet.structs.any? ? new.tap { |data| Prism.parse(source).value.accept(data) }.data : {}

  attr_reader :data

  def initialize
    super
    @data = {}
    @owners = []
    @own = nil
  end

  def visit_def_node(_node) = nil
  def visit_module_node(node) = with_owner(node, nil) { super }
  def visit_class_node(node) = with_owner(node, Sorbet.base_of(node, @owners)) { super }

  def visit_call_node(node)
    return super unless @own && node.receiver.nil?

    first, *rest = node.arguments&.arguments
    if @own[:fields] && %i[const prop].include?(node.name) && first.is_a?(Prism::SymbolNode)
      @own[:fields] << field(node, first.unescaped, rest)
    elsif @own[:values] && node.name == :enums && node.block.is_a?(Prism::BlockNode)
      values = node.block.body&.body.to_a.grep(Prism::ConstantWriteNode)
      @own[:values].concat(values.filter_map { |value| value_of(value) })
    end
  end

  private

  def with_owner(node, base)
    @owners.push(node.constant_path.slice)
    saved = @own
    @own = base && (@data[@owners.join("::")] ||= base == :enum ? { values: [] } : { fields: [] })
    yield
  ensure
    @own = saved
    @owners.pop
  end

  def field(node, name, (type, options))
    type, options = nil, type if type.is_a?(Prism::KeywordHashNode)
    given = options.is_a?(Prism::KeywordHashNode) ? options.elements.grep(Prism::AssocNode).to_h { |pair| [pair.key.slice.delete(":"), pair.value] } : {}
    default = given["default"] ? { default: MacroCall.literal(Sorbet.unwrapped(given["default"])) } : given["factory"] ? { default: MacroCall::NON_LITERAL } : {}
    { name:, readonly: node.name == :const, type: type_of(type), line: node.location.start_line, **default }
  end

  def value_of(node)
    call = Sorbet.unwrapped(node.value)
    return unless call.is_a?(Prism::CallNode) && call.name == :new && call.receiver.nil?

    given = call.arguments&.arguments&.first
    { name: node.name, line: node.location.start_line, value: given ? MacroCall.literal(given) : node.name.to_s.downcase }
  end

  def type_of(node)
    case node
    when Prism::ConstantReadNode, Prism::ConstantPathNode
      name = node.slice.delete_prefix("::")
      SCALARS[name] || (name.start_with?("T::") ? "unknown" : { const: node.slice })
    when Prism::ParenthesesNode then node.body&.body.to_a.one? ? type_of(node.body.body.first) : "unknown"
    when Prism::CallNode then generic(node, (node.arguments&.arguments || []).map { |arg| type_of(arg) })
    else "unknown"
    end
  end

  def generic(node, args)
    case "#{node.receiver&.slice&.delete_prefix("::")}.#{node.name}"
    when "T.nilable" then { any: [*args, "null"] }
    when "T.any" then { any: args }
    when "T::Array.[]" then { array: args.first }
    when "T::Hash.[]" then { hash: args }
    else "unknown"
    end
  end
end

macros = JSON.parse(ARGV.fetch(0)).transform_values { |names| names.map(&:to_sym) }
Sorbet.structs = macros["sorbet"].drop(1).map(&:to_s)
files = JSON.parse($stdin.read.force_encoding("UTF-8")).to_h do |file, (level, source)|
  next [file, DatabaseReader.new(source).extracted] if level == "databases"

  data = macros["sorbet"].any? ? SorbetData.read(source) : {}
  source = Sorbet.strip(source) if macros["sorbet"].any?
  declared = %w[jobs other].include?(level) ? macros["levels"] : []
  MacroCall.app_macros = macros["models"] + declared
  visitor =
    case file.end_with?(".rake") ? "rake" : level
    when "schema" then SchemaVisitor.new
    when "migration" then MigrationVisitor.new
    when "config" then ConfigVisitor.new
    when "spec" then SpecVisitor.new
    when "routes" then RoutesVisitor.new
    when "rake" then RakeVisitor.new(level, macros["filters"], declared)
    else AppVisitor.new(level, macros["filters"], declared)
    end
  Prism.parse(source).value.accept(visitor)
  extracted = visitor.extracted
  data.each { |owner, own| extracted.dig(:owners, owner)&.merge!(own) }
  [file, extracted]
end
puts JSON.generate(files)
