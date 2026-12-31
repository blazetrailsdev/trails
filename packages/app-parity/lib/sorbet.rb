# frozen_string_literal: true

require "prism"

class Sorbet < Prism::Visitor
  MIXIN = /\A(?:::)?T::(?:Sig|Helpers|Generic)\b/
  HELPERS = %i[abstract! interface! final! sealed! requires_ancestor mixes_in_class_methods].freeze
  TYPES = %i[type_member type_template type_alias].freeze
  WRAPPERS = %i[must let cast unsafe bind absurd reveal_type assert_type!].freeze
  BASES = { "Struct" => :struct, "ImmutableStruct" => :struct, "InexactStruct" => :struct, "Enum" => :enum }.freeze
  GENERIC = /\A(?:::)?T::(Array|Hash|Set|Range|Enumerable|Enumerator|Class|Module)\z/
  SPACED = %r{\G[ \t]+[-+*&%/<?:(\[]}n
  ATOM = /::(?:Self|\w*Variable\w*Read|Constant\w*|String|Symbol|Integer|Float|True|False|Nil)Node\z/

  singleton_class.attr_accessor :structs
  self.structs = []

  def self.strip(source) = source.match?(/\bT(?:::|\.)|\bsig\b/) || structs.any? ? new(source).stripped : source

  def self.own_base_of(node) = BASES[node.superclass&.slice.to_s[/\A(?:::)?T::(\w+)\z/, 1]]
  def self.base_of(node, owners) = own_base_of(node) || (:struct if structs.include?([*owners, node.constant_path.slice].join("::")))
  def self.t?(node) = node.is_a?(Prism::ConstantReadNode) || node.is_a?(Prism::ConstantPathNode) ? node.slice.delete_prefix("::") == "T" : false

  def self.unwrapped(node)
    return node unless node.is_a?(Prism::CallNode) && t?(node.receiver) && WRAPPERS.include?(node.name) && node.arguments

    unwrapped(node.arguments.arguments.first)
  end

  def initialize(source)
    super()
    @source = source
    @blanked = source.b
    @owners = []
    @is_sorbet = source.match?(/\bT(?:::|\.)[A-Za-z]/)
  end

  def stripped
    Prism.parse(@source).value.accept(self)
    @blanked.force_encoding(@source.encoding)
  end

  def visit_class_node(node)
    blank(node.inheritance_operator_loc.start_offset, node.superclass.location.end_offset) if self.class.own_base_of(node)
    within(self.class.base_of(node, @owners)) { owned(node) { super } }
  end

  def visit_module_node(node) = within(nil) { owned(node) { super } }
  def visit_def_node(node) = within(nil) { super }

  def visit_call_node(node)
    args = node.arguments&.arguments || []
    return unwrap(node, args) if sorbet?(node.receiver) && WRAPPERS.include?(node.name) && args.any?
    return generic(node) if node.name == :[] && node.receiver&.slice&.match?(GENERIC)
    return blank_node(node) if (node.name == :type_alias && sorbet?(node.receiver)) || sig?(node) || (node.receiver.nil? && annotation?(node, args))
    return read_property(node, *args) if @base == :struct && node.receiver.nil? && %i[const prop].include?(node.name) && args.any?
    return super unless @base == :enum && node.receiver.nil?
    return blank_node(node) if node.name == :new
    return super unless node.name == :enums && node.block.is_a?(Prism::BlockNode)

    blank(node.location.start_offset, node.block.opening_loc.end_offset)
    blank(node.block.closing_loc.start_offset, node.location.end_offset)
    visit(node.block.body)
  end

  private

  def sorbet?(node) = self.class.t?(node)

  def sig?(node)
    node.name == :sig && node.block.is_a?(Prism::BlockNode) && (node.receiver.nil? || node.receiver.slice.match?(MIXIN))
  end

  def annotation?(node, args)
    return args.any? && args.all? { |arg| arg.slice.match?(MIXIN) } if %i[extend include].include?(node.name)
    @is_sorbet && (HELPERS + TYPES).include?(node.name)
  end

  def read_property(node, name, type = nil, options = nil)
    type, options = nil, type if type.is_a?(Prism::KeywordHashNode)
    blank_arguments([type].compact, options ? [type].compact : [name, type].compact)
    at = node.message_loc
    @blanked[at.start_offset...at.end_offset] = "attr".rjust(at.length)
    visit(options)
  end

  def generic(node)
    at = node.location
    name = node.receiver.slice[GENERIC, 1]
    blank(at.start_offset, at.end_offset)
    seated = prefixed?(at) ? name.ljust(at.length) : name.rjust(at.length)
    return @blanked[at.start_offset...at.end_offset] = seated if at.start_line == at.end_line

    @blanked[at.start_offset, name.length + 1] = "(#{name}"
    @blanked[at.end_offset - 1] = ")"
  end

  def unwrap(node, args)
    at = node.location
    blank(at.start_offset, node.opening_loc&.end_offset || node.message_loc.end_offset)
    blank_arguments(args.drop(1), args)
    if node.opening_loc
      @blanked[at.start_offset] = "("
      is_bare = args.first.class.name.match?(ATOM) && !node.slice.include?("\n") && !@blanked.index(SPACED, at.end_offset)
      is_bare &&= !prefixed?(at)
      @blanked[at.start_offset...at.end_offset] = args.first.slice.b.rjust(at.length) if is_bare
    end
    visit(args.first)
  end

  def prefixed?(at) = @blanked[0, at.start_offset].end_with?("*", "&", "-")

  def blank_arguments(args, before_commas)
    args.each { |arg| blank(arg.location.start_offset, arg.location.end_offset) }
    before_commas.each { |arg| @blanked.index(/\G\s*,/n, arg.location.end_offset) && @blanked[$~.end(0) - 1] = " " }
  end

  def blank_node(node)
    blank(node.location.start_offset, node.location.end_offset)
    @blanked[node.location.start_offset, 3] = "nil" if [*TYPES, :new].include?(node.name)
  end

  def blank(from, to) = @blanked[from...to] = @blanked[from...to].gsub(/[^\n]/n, " ")

  def owned(node)
    @owners.push(node.constant_path.slice)
    yield
  ensure
    @owners.pop
  end

  def within(base)
    saved = @base
    @base = base
    yield
  ensure
    @base = saved
  end
end
