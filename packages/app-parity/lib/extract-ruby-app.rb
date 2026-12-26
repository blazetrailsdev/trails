# frozen_string_literal: true

# Lists, per Ruby file of a Rails application, the methods and scopes
# it defines and the tests it declares, and the calls db/schema.rb makes.
# Read by app-compare.ts.
#
# Usage: ruby extract-ruby-app.rb <app-root>
require "json"
require "prism"

class AppVisitor < Prism::Visitor
  attr_reader :methods, :tests

  def initialize(test_file)
    super()
    @test_file = test_file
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

  def visit_def_node(node)
    singleton = !node.receiver.nil? || @singleton.positive?
    if @test_file && !singleton && node.name.to_s.start_with?("test_")
      @tests << { name: node.name.to_s.delete_prefix("test_").tr("_", " "), line: node.location.start_line }
    else
      @methods << { owner: @owners.join("::"), name: node.name.to_s, singleton:, line: node.location.start_line }
    end
    super
  end

  def visit_call_node(node)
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
          return super
        ensure
          @singleton -= 1
        end
      end
    end
    super
  end

  private

  def with_owner(name)
    @owners.push(name)
    saved = @singleton
    @singleton = 0
    yield
  ensure
    @singleton = saved
    @owners.pop
  end
end

# Reads db/schema.rb as the calls its `define` block makes, arguments as
# literals, in the shape parseSchemaDefinition gives db/schema.ts.
class SchemaVisitor < Prism::Visitor
  attr_reader :schema

  def visit_call_node(node)
    return super unless @schema.nil? && node.name == :define && node.block.is_a?(Prism::BlockNode)

    receiver = node.receiver
    version = receiver.arguments&.arguments&.first if receiver.is_a?(Prism::CallNode) && receiver.name == :[]
    info = node.arguments&.arguments&.first
    @schema = { schemaVersion: version&.slice, info: info ? literal(info) : {}, statements: statements(node.block) }
  end

  private

  def statements(block)
    param = block.parameters&.parameters&.requireds&.first&.name if block.parameters.is_a?(Prism::BlockParametersNode)
    (block.body&.body || []).map { |node| statement(node, param) }
  end

  def statement(node, param)
    line = node.location.start_line
    on_param = node.is_a?(Prism::CallNode) && node.receiver.is_a?(Prism::LocalVariableReadNode) && node.receiver.name == param
    unless node.is_a?(Prism::CallNode) && (param ? on_param : node.receiver.nil?)
      return { call: nil, args: [node.slice], line: }
    end

    args = (node.arguments&.arguments || []).map { |arg| literal(arg) }
    call = { call: node.name.to_s, args:, line: }
    call[:body] = statements(node.block) if node.block.is_a?(Prism::BlockNode)
    call
  end

  def literal(node)
    case node
    when Prism::StringNode, Prism::SymbolNode then node.unescaped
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
    else { "$code" => node.slice }
    end
  end
end

root = ARGV.fetch(0)
files = {}
Dir.chdir(root) do
  Dir.glob("{app,lib,test}/**/*.rb").sort.each do |file|
    visitor = AppVisitor.new(file.start_with?("test/"))
    Prism.parse_file(file).value.accept(visitor)
    files[file] = { methods: visitor.methods, tests: visitor.tests }
  end
  if File.file?("db/schema.rb")
    visitor = SchemaVisitor.new
    Prism.parse_file("db/schema.rb").value.accept(visitor)
    files["db/schema.rb"] = { methods: [], tests: [], schema: visitor.schema }
  end
end
puts JSON.generate(files)
