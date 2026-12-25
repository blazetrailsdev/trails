# frozen_string_literal: true

# Lists, per Ruby file of a Rails application, the methods and scopes
# it defines and the tests it declares, and under app/models the macros each
# class or module body calls. Read by app-compare.ts.
#
# Usage: ruby extract-ruby-app.rb <app-root>
require "json"
require "prism"

# Reads one macro call into `{ macro:, name:, options:, line: }` rows, one per
# name it declares. A value that is not a literal is NON_LITERAL.
class MacroCall
  NON_LITERAL = "<non-literal>"
  CALLBACK = /\A(before|after|around)_\w+\z/
  VALIDATION = /\Avalidates?\z|\Avalidates_\w+\z/
  ASSOCIATIONS = %i[has_many has_one belongs_to has_and_belongs_to_many].freeze
  ATTRIBUTES = %i[
    delegated_type scope enum has_secure_password has_one_attached has_many_attached
    has_rich_text store store_accessor serialize
  ].freeze

  def self.match?(name)
    ASSOCIATIONS.include?(name) || ATTRIBUTES.include?(name) || several?(name)
  end

  # The macros whose every positional argument is a name of its own.
  def self.several?(name) = %i[delegate include].include?(name) || name.match?(CALLBACK) || name.match?(VALIDATION)

  def initialize(node)
    @macro = node.name
    @line = node.location.start_line
    *positional, last = node.arguments&.arguments
    if last.is_a?(Prism::KeywordHashNode) || (last.is_a?(Prism::HashNode) && @macro != :enum)
      @options = last
    elsif last
      positional << last
    end
    @positional = positional
  end

  def rows
    return old_enum_rows if @macro == :enum && @positional.empty?
    return names.map { |name| row(name, options) } if self.class.several?(@macro)

    [row(@positional.empty? ? "password" : name_of(@positional.first), positional_options.merge(options))]
  end

  private

  def row(name, options) = { macro: @macro, name:, options:, line: @line }

  def names = @positional.empty? ? [NON_LITERAL] : @positional.map { |node| name_of(node) }

  # The parameter each macro reads a second positional argument into.
  def positional_options
    rest = @positional.drop(1)
    case @macro
    when *ASSOCIATIONS then rest.empty? ? {} : { "scope" => literal(rest.first) }
    when :enum then rest.empty? ? {} : { "values" => literal(rest.first) }
    when :store_accessor then { "keys" => rest.flat_map { |node| literal(node) } }
    when :serialize then rest.empty? ? {} : { "coder" => literal(rest.first) }
    else {}
    end
  end

  # `enum(name, values = nil, **options)` takes the options as the values when
  # it is given no values (activerecord/lib/active_record/enum.rb).
  def options
    read = pairs(@options)
    @macro == :enum && @positional.one? ? { "values" => read } : read
  end

  # Before Rails 7: `enum status: { draft: 0 }, _prefix: true`.
  def old_enum_rows
    settings, enums = pairs(@options).partition { |key, _| key.start_with?("_") }.map(&:to_h)
    enums.map { |name, values| row(name, { "values" => values }.merge(settings.transform_keys { |key| key.delete_prefix("_") })) }
  end

  def pairs(hash)
    (hash&.elements || []).to_h do |element|
      next ["**", NON_LITERAL] unless element.is_a?(Prism::AssocNode)

      key = element.key
      [text?(key) ? key.unescaped : key.slice, literal(element.value)]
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

  def literal(node)
    case node
    when Prism::SymbolNode, Prism::StringNode then node.unescaped
    when Prism::IntegerNode, Prism::FloatNode then node.value
    when Prism::TrueNode then true
    when Prism::FalseNode then false
    when Prism::NilNode then nil
    when Prism::ArrayNode then node.elements.map { |element| literal(element) }
    when Prism::HashNode then pairs(node)
    else NON_LITERAL
    end
  end
end

class AppVisitor < Prism::Visitor
  attr_reader :methods, :tests, :models

  def initialize(file)
    super()
    @test_file = file.start_with?("test/")
    @model_file = file.start_with?("app/models/")
    @declaring = false
    @models = {}
    @owners = []
    @singleton = 0
    @methods = []
    @tests = []
  end

  def visit_class_node(node) = with_owner(node.constant_path.slice) { super }
  def visit_module_node(node) = with_owner(node.constant_path.slice) { super }

  def visit_singleton_class_node(node)
    @singleton += 1
    super
  ensure
    @singleton -= 1
  end

  def visit_lambda_node(node) = without_macros { super }

  def visit_def_node(node)
    singleton = !node.receiver.nil? || @singleton.positive?
    if @test_file && !singleton && node.name.to_s.start_with?("test_")
      @tests << { name: node.name.to_s.delete_prefix("test_").tr("_", " "), line: node.location.start_line }
    else
      @methods << { owner: @owners.join("::"), name: node.name.to_s, singleton:, line: node.location.start_line }
    end
    without_macros { super }
  end

  def visit_call_node(node)
    if node.receiver.nil? || node.receiver.is_a?(Prism::SelfNode)
      if @declaring && @singleton.zero? && MacroCall.match?(node.name)
        @models[@owners.join("::")].concat(MacroCall.new(node).rows)
        return without_macros { visit_listed_call(node) { super } }
      end
    end
    visit_listed_call(node) { super }
  end

  private

  # Records a `test`, a `scope` or a `class_methods` block, then yields to
  # visit the call's children.
  def visit_listed_call(node)
    if node.receiver.nil?
      first = node.arguments&.arguments&.first
      case node.name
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
          return yield
        ensure
          @singleton -= 1
        end
      end
    end
    yield
  end

  def without_macros
    saved = @declaring
    @declaring = false
    yield
  ensure
    @declaring = saved
  end

  def with_owner(name)
    @owners.push(name)
    saved = [@singleton, @declaring]
    @singleton = 0
    @declaring = @model_file
    @models[@owners.join("::")] ||= [] if @model_file
    yield
  ensure
    @singleton, @declaring = saved
    @owners.pop
  end
end

root = ARGV.fetch(0)
files = {}
Dir.chdir(root) do
  Dir.glob("{app,lib,test}/**/*.rb").sort.each do |file|
    visitor = AppVisitor.new(file)
    Prism.parse_file(file).value.accept(visitor)
    files[file] = { methods: visitor.methods, tests: visitor.tests, models: visitor.models }
  end
end
puts JSON.generate(files)
