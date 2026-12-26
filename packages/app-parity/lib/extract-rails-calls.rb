# frozen_string_literal: true

# Lists, per Ruby file or template of a Rails application, the classes and modules
# it opens and every call it makes, with what is known of the call's receiver.
# Read by readiness.ts.
require "json"
require "prism"

%w[base64 bigdecimal date digest erb fileutils ipaddr logger net/http openssl pathname securerandom set tempfile time uri yaml].each do |lib|
  require lib
rescue LoadError
  nil
end

class CallVisitor < Prism::Visitor
  GENERATES = /\A(?:[cm]?attr(?:_\w+)?|[cm]attr_\w+|thread_mattr_\w+|class_attribute|delegate|has_\w+|belongs_to|alias_\w+|store_accessor|attribute|enum|identified_by|define_method)\z/
  LITERAL = /\APrism::(?:Interpolated)?(String|Symbol|Integer|Float|Array|Hash|Range)Node\z/

  def extracted = { entities: @entities, calls: @calls }

  def initialize
    super
    @owners = []
    @side = :instance
    @entities = {}
    @calls = []
    @indexes = {}.compare_by_identity
  end

  def visit_class_node(node) = with_owner(node, node.superclass&.slice) { visit(node.body) }
  def visit_module_node(node) = with_owner(node, nil) { visit(node.body) }
  def visit_lambda_node(node) = with_side(@side == :class ? :block : @side) { super }
  def visit_singleton_class_node(node) = with_side(:singleton) { super }

  def visit_def_node(node)
    side = node.receiver || @side == :singleton || @side == :methods ? :class : :instance
    entity&.fetch(side)&.push(node.name)
    with_side(side) { super }
  end

  def visit_call_node(node)
    declare(node) if on_self?(node) && entity && @side != :instance
    visit(node.receiver)
    visit(node.arguments)
    with_side(block_side(node)) { visit(node.block) }
    receiver = receiver(node.receiver)
    @indexes[node] = @calls.size
    @calls << { name: node.name, line: node.message_loc&.start_line || node.location.start_line, owner: @owners.last || "", side: self_side, receiver:, core: core?(node.name, receiver), list: Array.method_defined?(node.name) }
  end

  private

  def entity = @entities[@owners.last]
  def on_self?(node) = node.receiver.nil? || node.receiver.is_a?(Prism::SelfNode)
  def self_side = %i[instance block].include?(@side) ? @side : :class

  def block_side(node)
    return @side unless @side == :class && node.block.is_a?(Prism::BlockNode)

    { class_methods: :methods, included: :class }.fetch(node.name, :block)
  end

  def declare(node)
    args = node.arguments&.arguments || []
    names = args.grep(Prism::SymbolNode).map(&:unescaped)
    case node.name
    when :include, :prepend then entity[:includes].concat(args.map(&:slice))
    when :extend then entity[:extends].concat(args.map(&:slice))
    when :scope then entity[:scopes].concat(names)
    when GENERATES
      names.concat(names.map { |name| "#{name}=" }, names.map { |name| "#{name}?" })
      entity[:instance].concat(names)
      entity[:class].concat(names) if @side == :singleton || node.name.match?(/\A[cm]attr_|class_attribute|thread_|\Aattribute\z/)
    end
  end

  def receiver(node)
    case node
    when nil, Prism::SelfNode then nil
    when Prism::ConstantReadNode, Prism::ConstantPathNode then { const: node.slice }
    when Prism::CallNode then { call: @indexes[node] }
    when Prism::ParenthesesNode
      body = node.body.is_a?(Prism::StatementsNode) ? node.body.body : []
      body.one? ? receiver(body.first) : { code: "(…)" }
    else
      literal = node.class.name[LITERAL, 1]
      literal ? { literal: } : { code: node.slice.lines.first.strip[0, 40] }
    end
  end

  def core?(name, receiver)
    owner = Object.const_get(receiver[:literal]) if receiver&.key?(:literal)
    const = receiver && receiver[:const]
    return true if (owner || Object).method_defined?(name)
    return (Object.const_defined?(const) ? Object.const_get(const).respond_to?(name) : Class.method_defined?(name)) if const

    receiver.nil? && (Object.private_method_defined?(name) || (@side != :instance && (Class.method_defined?(name) || Class.private_method_defined?(name))))
  rescue NameError
    false
  end

  def with_owner(node, superclass)
    name = node.constant_path.slice
    @owners.push(name.start_with?("::") ? name.delete_prefix("::") : [@owners.last, name].compact.join("::"))
    @entities[@owners.last] ||= { module: node.is_a?(Prism::ModuleNode), superclass:, includes: [], extends: [], instance: [], class: [], scopes: [] }
    with_side(:class) { yield }
  ensure
    @owners.pop
  end

  def with_side(side)
    saved = @side
    @side = side
    yield
  ensure
    @side = saved
  end
end

def ruby_of(template)
  template.split(/(<%%|<%.*?%>)/m).map do |part|
    code = part[/\A<%(?![%#])[=-]?(.*?)-?%>\z/m, 1]
    code ? "#{code};" : "\n" * part.count("\n")
  end.join
end

files = JSON.parse($stdin.read.force_encoding("UTF-8")).to_h do |file, source|
  visitor = CallVisitor.new
  Prism.parse(file.end_with?(".erb") ? ruby_of(source) : source).value.accept(visitor)
  [file, visitor.extracted]
end
puts JSON.generate(files)
