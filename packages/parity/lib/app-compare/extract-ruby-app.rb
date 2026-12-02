# frozen_string_literal: true

# Lists, per Ruby file of a vendored Rails application, the methods and scopes
# it defines and the tests it declares. Read by app-compare.ts.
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

root = ARGV.fetch(0)
files = {}
Dir.chdir(root) do
  Dir.glob("{app,lib,test}/**/*.rb").sort.each do |file|
    visitor = AppVisitor.new(file.start_with?("test/"))
    Prism.parse_file(file).value.accept(visitor)
    files[file] = { methods: visitor.methods, tests: visitor.tests }
  end
end
puts JSON.generate(files)
