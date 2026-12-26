# frozen_string_literal: true

# Lists, per Ruby file of a Rails application, the methods, scopes and filters
# it defines, the params it permits and the tests it declares. Read by
# app-compare.ts.
#
# Usage: ruby extract-ruby-app.rb <filter-macro>... < {"<path>":"<source>"}
require "json"
require "prism"

class AppVisitor < Prism::Visitor
  CONDITIONS = %w[only except if unless].freeze
  PARAMS_READERS = %i[require fetch dig [] expect].freeze

  attr_reader :methods, :tests, :filters, :permits

  def initialize(test_file, macros)
    super()
    @test_file = test_file
    @macros = macros
    @owners = []
    @singleton = 0
    @in_class = false
    @visibility = :public
    @methods = []
    @tests = []
    @filters = []
    @permits = []
  end

  def visit_class_node(node) = with_owner(node.constant_path.slice, true) { super }
  def visit_module_node(node) = with_owner(node.constant_path.slice, false) { super }
  def visit_block_node(node) = with_visibility(@visibility) { super }

  def visit_singleton_class_node(node)
    @singleton += 1
    with_visibility(:public) { super }
  ensure
    @singleton -= 1
  end

  def visit_def_node(node)
    singleton = !node.receiver.nil? || @singleton.positive?
    if @test_file && !singleton && node.name.to_s.start_with?("test_")
      @tests << { name: node.name.to_s.delete_prefix("test_").tr("_", " "), line: node.location.start_line }
    else
      action = @in_class && !singleton && @visibility == :public && node.name != :initialize
      @methods << { owner: @owners.join("::"), name: node.name.to_s, singleton:, action:, line: node.location.start_line }
    end
    super
  end

  def visit_call_node(node)
    args = node.arguments&.arguments || []
    @filters.concat(filters_of(node, args)) if @macros.include?(node.name)
    @permits.concat(permits_of(node, args)) if %i[permit expect].include?(node.name)
    if node.receiver.nil?
      first = args.first
      case node.name
      when :public, :protected, :private
        return with_visibility(node.name) { super } if first.is_a?(Prism::DefNode)

        args.empty? ? @visibility = node.name : set_visibility(node.name, args)
      when :test
        case first
        when Prism::StringNode
          @tests << { name: first.unescaped, line: node.location.start_line }
        when Prism::InterpolatedStringNode
          @tests << { name: first.slice[1...-1], line: node.location.start_line, interpolated: true }
        end
      when :scope
        if first.is_a?(Prism::SymbolNode)
          @methods << { owner: @owners.join("::"), name: first.unescaped, singleton: true, scope: true, line: node.location.start_line }
        end
      when :class_methods
        @singleton += 1
        begin
          return super
        ensure
          @singleton -= 1
        end
      end
    end
    super
  end

  private

  def with_owner(name, in_class)
    @owners.push(name)
    saved = [@singleton, @in_class]
    @singleton = 0
    @in_class = in_class
    with_visibility(:public) { yield }
  ensure
    @singleton, @in_class = saved
    @owners.pop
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
    owner = @owners.join("::")
    @methods.each do |m|
      next if m[:singleton] || m[:owner] != owner || !names.include?(m[:name])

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

  def filters_of(node, args)
    options, callbacks = args.partition { |arg| arg.is_a?(Prism::KeywordHashNode) || arg.is_a?(Prism::HashNode) }
    names = callbacks.map { |arg| callback(arg) }
    names << "{ }" if node.block
    names << "" if names.empty?
    conditions = options.flat_map(&:elements).each_with_object({}) do |pair, all|
      if pair.is_a?(Prism::AssocSplatNode)
        all["**"] = nil
      elsif CONDITIONS.include?(key = literal(pair.key))
        all[key] = literals(pair.value)
      end
    end
    names.map { |name| { macro: node.name.to_s, name:, conditions:, line: node.location.start_line } }
  end

  def callback(arg)
    arg = arg.receiver if arg.is_a?(Prism::CallNode) && arg.name == :new && arg.receiver
    case arg
    when Prism::SymbolNode, Prism::StringNode then ":#{arg.unescaped}"
    when Prism::ConstantReadNode, Prism::ConstantPathNode then arg.slice
    when Prism::SplatNode then "*"
    else "{ }"
    end
  end

  def permits_of(node, args)
    path = params_path(node.receiver)
    return [] if path.nil? && node.name == :expect

    filters = args.flat_map { |arg| arg.is_a?(Prism::ArrayNode) ? arg.elements : [arg] }
    permitted(path || "*", filters).map { |name| { name:, line: node.location.start_line } }
  end

  def params_path(node)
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

macros = ARGV.map(&:to_sym)
files = JSON.parse($stdin.read.force_encoding("UTF-8")).to_h do |file, source|
  visitor = AppVisitor.new(file.start_with?("test/"), macros)
  Prism.parse(source).value.accept(visitor)
  [file, { methods: visitor.methods, tests: visitor.tests, filters: visitor.filters, permits: visitor.permits }]
end
puts JSON.generate(files)
