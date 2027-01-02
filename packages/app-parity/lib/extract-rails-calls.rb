# frozen_string_literal: true

require "json"
require "prism"
require_relative "sorbet"

%w[base64 bigdecimal date digest erb fileutils ipaddr logger net/http openssl pathname securerandom set tempfile time uri yaml].each do |lib|
  require lib
rescue LoadError
  nil
end

module Literals
  def text_of(node)
    case node
    when Prism::SymbolNode, Prism::StringNode then node.unescaped
    when Prism::ConstantReadNode, Prism::ConstantPathNode then node.slice
    end
  end

  def hash_of(node) = node.elements.grep(Prism::AssocNode).to_h { |pair| [text_of(pair.key), pair.value] }
  def list_of(node) = (node.is_a?(Prism::ArrayNode) ? node.elements : [node]).filter_map { |value| text_of(value) }
end

class InflectionVisitor < Prism::Visitor
  include Literals

  FILE = "config/initializers/inflections.rb"
  attr_reader :rules

  def self.read(source) = new.tap { |visitor| Prism.parse(source).value.accept(visitor) if source }

  def acronyms = @acronyms.values.grep(/\A\w+\z/).sort_by { |acronym| -acronym.length }

  def initialize
    super
    @acronyms = {}
    @rules = []
  end

  def visit_call_node(node)
    given = (node.arguments&.arguments || []).flat_map { |arg| arg.is_a?(Prism::SplatNode) ? words_of(arg.expression) : [arg] }
    args = given.map { |arg| literal_of(arg) }
    case node.name
    when :inflections then return unless [[], ["en"]].include?(args)
    when :acronym then args.first&.then { |word| @acronyms[word.downcase] = word }
    when :irregular then @rules << [node.name, *args] if args.size == 2 && args.all?(/./)
    when :plural, :singular
      rule = regexp_of(given.first) || args.first
      @rules << [node.name, rule, args.last] if args.size == 2 && rule && args.last
    when :uncountable
      @rules << [node.name, *given.flat_map { |arg| words_of(arg) }.filter_map { |arg| literal_of(arg) }]
    when :clear
      scope = given.empty? ? "all" : (args.first if given.first.is_a?(Prism::SymbolNode))
      @acronyms.clear if %w[all acronyms].include?(scope)
      @rules << [node.name, scope] if scope
    end
    super
  end

  private

  def words_of(node) = node.is_a?(Prism::ArrayNode) ? node.elements : [node]
  def literal_of(node) = (node.unescaped if node.is_a?(Prism::SymbolNode) || node.is_a?(Prism::StringNode))

  def regexp_of(node)
    return unless node.is_a?(Prism::RegularExpressionNode)

    { "$regexp" => [node.unescaped, { i: node.ignore_case?, m: node.multi_line?, x: node.extended? }.select { |_, on| on }.keys.join] }
  end
end

class RouteVisitor < Prism::Visitor
  include Literals

  ACTIONS = %w[index create new edit show update destroy].freeze
  CONSTANT = /\A(?:::)?[A-Z]\w*(?:::[A-Z]\w*)*\z/

  def extracted = { routes: @names.reject(&:empty?), deviseScopes: @devise_scopes }

  def initialize(sources)
    super()
    @names = []
    @devise_scopes = []
    @concerns = {}
    @scope = { depth: 0 }
    @sources = sources
    @acronyms = InflectionVisitor.read(sources[InflectionVisitor::FILE]).acronyms
    sources.keys.grep(%r{(\A|/)config/routes\.rb\z}).each { |file| draw(@routes = file) }
  end

  def draw(file) = @sources[file]&.then { |source| visit(Prism.parse(source).value) }

  def visit_call_node(node)
    args = node.arguments&.arguments || []
    options = args.last.is_a?(Prism::KeywordHashNode) ? hash_of(args.last) : {}
    named = args.grep_v(Prism::KeywordHashNode).flat_map { |arg| list_of(arg) }
    as = text_of(options["as"])
    shallow = options["shallow"] ? options["shallow"].is_a?(Prism::TrueNode) : @scope[:shallow]
    case node.name
    when :concern then return @concerns[named.first] = node.block
    when :concerns then visit_all(@concerns.values_at(*named))
    when :resources, :resource
      return within(shallow: options["shallow"].is_a?(Prism::TrueNode) || @scope[:shallow]) do
        nested { named.each { |name| scope(prefixes_of(options.except("as")), shallow, options.except("only", "except")) { resource(node, as || name, options) } } }
      end
    when :shallow then return within(shallow: true) { visit(node.block) }
    when :scope then return scope(prefixes_of(options), shallow, options) { visit(node.block) }
    when :namespace
      prefixes = prefixes_of(options)
      prefixes["as"] = named.first unless options.key?("as")
      prefixes["shallow_prefix"] = prefixes["as"] if prefixes.key?("as") && !options.key?("shallow_prefix")
      return nested { scope(prefixes, shallow, options) { visit(node.block) } }
    when :collection, :member, :new then return on(node.name.to_s) { visit(node.block) }
    when :nested then return nested { visit(node.block) }
    when :draw then named.each { |name| draw("#{@routes.delete_suffix(".rb")}/#{name}.rb") }
    when :direct then @names.concat(named.first(1))
    when :devise_for
      singular = text_of(options["singular"])
      scoped = as || @scope[:as]&.then { |prefix| prefix unless prefix.empty? }
      @devise_scopes.concat(named.map { |name| singular || "<#{merge(scoped, name).tr("/", "_")}>" })
    when :root then route(name_of(options, "root"), "root")
    when :mount
      app = args.grep_v(Prism::KeywordHashNode).first&.then { |arg| text_of(arg) || "" } || options.keys.grep(CONSTANT).first
      route(name_of(options, app_name(app)), text_of(options["on"]))
    when :get, :post, :put, :patch, :delete, :match
      paths = named.empty? ? options.keys.compact.grep_v(/\A(?:to|as|on|via|controller|action|constraints|defaults|format|path)\z/) : named
      paths.each { |path| route(name_of(options, path.delete_prefix("/").tr("-/", "__")), text_of(options["on"]), !options.key?("as")) }
    end
    super
  end

  private

  def scope(prefixes, shallow, options, &)
    prefixes["shallow_prefix"] ||= prefixes["as"] if prefixes.key?("as") && !@scope[:nested]
    merged = prefixes.to_h { |key, prefix| [key.to_sym, merge(@scope[key.to_sym], prefix)] }
    within(shallow:, **merged, actions: actions_of(options), &)
  end

  def prefixes_of(options)
    given = options.slice("as", "shallow_prefix").select { |_, value| value.is_a?(Prism::NilNode) || text_of(value) }
    given.transform_values { |value| text_of(value) }
  end

  def merge(parent, child) = parent ? "#{parent}_#{child}" : child

  def name_of(options, default) = options.key?("as") ? text_of(options["as"])&.delete_prefix("/")&.tr("-/", "__") : default

  def app_name(app)
    return if app.nil? || !app.match?(CONSTANT) || app.match?(/(?:Engine|Railtie)\z/)
    return if app[/\w+\z/].match?(/\A[A-Z\d_]+\z/) && !@acronyms.include?(app[/\w+\z/])

    word = app.delete_prefix("::").gsub("::", "/")
    word = word.gsub(/(?:(?<=([A-Za-z\d]))|\b)(#{@acronyms.join("|")})(?=\b|[^a-z])/) { "#{$1 && "_"}#{$2.downcase}" } if @acronyms.any?
    word.gsub(/(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z\d])(?=[A-Z])/, "_").tr("/", "_").downcase
  end

  def actions_of(options) = options.slice("only", "except").then { |actions| actions.empty? ? @scope[:actions] : actions }

  def resource(node, name, options)
    only, except = actions_of(options)&.values_at("only", "except")
    singular, plural = node.name == :resource ? [name, name] : ["<#{name}>", "[#{name}]"]
    actions = (only ? list_of(only) : ACTIONS) - (except ? list_of(except) : [])
    within(resource: [singular, plural], on: nil, nested: false, depth: @scope[:depth] + (@scope[:shallow] ? 1 : 0)) do
      { "collection" => %w[index create], "new" => %w[new], "member" => %w[show update destroy edit] }.each { |level, names| (names & actions).each { |action| route(action, level, true) } }
      visit_all([*@concerns.values_at(*(list_of(options["concerns"]) if options["concerns"])), node.block])
    end
  end

  def route(name, level, is_action = false)
    return unless name&.match?(/\A(?:_?[a-z_]\w*)?\z/i)
    singular, plural = @scope[:resource]
    level = "member" if singular && singular == plural && [nil, "root"].include?(level)
    return on(level) { route(name, nil, is_action) } if singular && level && !@scope[:on]
    return nested { @names << join(@scope[:as], name) } unless singular && @scope[:on]

    name = nil if is_action && (ACTIONS - ["edit"]).include?(name)
    prefix = @scope[:as]
    parts = { "root" => [prefix, plural, name], "collection" => [name, prefix, plural], "new" => [name, "new", prefix, singular] }
    @names << join(*parts.fetch(@scope[:on], [name, prefix, singular]))
  end

  def on(level, &) = within(on: level, as: level == "member" ? member_as : @scope[:as], &)

  def nested(&)
    return yield if @scope[:resource].nil? || @scope[:on]

    within(as: merge(@scope[:depth].zero? ? @scope[:as] : member_as, @scope[:resource].first), resource: nil, nested: true, &)
  end

  def member_as = @scope[:shallow] && @scope[:resource]&.uniq&.size == 2 ? @scope[:shallow_prefix] : @scope[:as]

  def join(*parts) = parts.compact.reject(&:empty?).join("_")

  def within(**changes)
    saved = @scope
    @scope = @scope.merge(changes)
    yield
  ensure
    @scope = saved
  end
end

class CallVisitor < Prism::Visitor
  include Literals

  GENERATES = /\A(?:[cm]?attr(?:_\w+)?|[cm]attr_\w+|thread_mattr_\w+|class_attribute|delegate|has_\w+|belongs_to|alias_\w+|store_accessor|attribute|enum|identified_by|define_method)\z/
  ASSOCIATION = /\A(?:has_(?:many|one|and_belongs_to_many)|belongs_to|delegated_type)\z/
  ATTACHED = /\Ahas_(?:(one|many)_attached|rich_text)\z/
  ENUM_OPTIONS = %w[prefix suffix scopes default instance_methods validate].freeze
  CORE = [Array, Enumerable, Pathname, String].freeze
  GROUPS = %i[describe context feature fdescribe fcontext ffeature xdescribe xcontext xfeature shared_examples shared_examples_for shared_context].freeze
  LETS = %i[let let! subject subject!].freeze
  LITERAL = /\APrism::(?:Interpolated)?(String|Symbol|Integer|Float|Array|Hash|Range)Node\z/

  def extracted
    [*@calls, *@returns].each do |found|
      node = found.dig(:receiver, :call)
      found[:receiver][:call] = @indexes[node] if node
    end
    readers = @readers.reject { |found| @entities[found[:owner]][:instance].include?(found[:name].to_sym) }
    { entities: @entities, calls: @calls, returns: @returns + readers, globals: @globals, lets: @lets, specTypes: @spec_types, constants: @constants }
  end

  def initialize
    super
    @locals = {}
    @ivars = {}
    @following = []
    @owners = []
    @side = :instance
    @dsl = nil
    @entities = {}
    @calls = []
    @returns = []
    @globals = []
    @lets = []
    @spec_types = []
    @in_group = false
    @readers = []
    @its = {}.compare_by_identity
    @constants = []
    @indexes = {}.compare_by_identity
  end

  def visit_program_node(node)
    find_its(node, false)
    with_writes(node) { super }
  end

  def visit_class_node(node)
    refer_within(node.constant_path)
    refer_within(node.superclass) if node.superclass
    with_owner(node, node.superclass&.slice) { visit(node.body) }
  end

  def visit_module_node(node)
    refer_within(node.constant_path)
    with_owner(node, nil) { visit(node.body) }
  end

  def visit_constant_read_node(node) = refer(node)
  def visit_constant_path_node(node) = constant?(node) ? refer(node) : super
  def visit_lambda_node(node) = with_side(@side == :class ? :block : @side) { with_dsl(nil) { super } }
  def visit_singleton_class_node(node) = with_side(:singleton) { super }

  def visit_def_node(node)
    side = node.receiver || @side == :singleton || @side == :methods ? :class : :instance
    entity&.fetch(side)&.push(node.name)
    @globals << node.name if @owners.empty?
    with_side(side) do
      with_writes(node) do
        with_dsl(nil) { super }
        value_of(node)&.then { |receiver| @returns << { owner: @owners.last || "", side:, name: node.name, receiver: } unless receiver.keys == [:code] }
      end
    end
  end

  def visit_call_node(node)
    return if @its.key?(node)

    declare(node) if on_self?(node) && entity && @side != :instance
    define_let(node) if node.receiver.nil? && node.block && LETS.include?(node.name)
    is_group = node.block && GROUPS.include?(node.name)
    type_spec(node) if is_group
    visit(node.receiver)
    visit(node.arguments)
    outer, @in_group = @in_group, @in_group || is_group
    with_dsl(dsl_of(node)) { with_side(block_side(node)) { @side == :block && node.block ? with_writes(node.block) { visit(node.block) } : visit(node.block) } }
    @in_group = outer
    @indexes[node] = @calls.size
    record(node, node.name)
    return unless node.block.is_a?(Prism::BlockArgumentNode) && node.block.expression.is_a?(Prism::SymbolNode)

    record(node.block, node.block.expression.unescaped, { code: "#{node.name} { it }" })
  end

  %w[call_and call_or call_operator index_and index_or index_operator].each do |kind|
    define_method(:"visit_#{kind}_write_node") do |node|
      visit_child_nodes(node)
      names = kind.start_with?("call") ? [node.read_name, node.write_name] : %i[[] []=]
      names.each { |name| record(node, name) }
    end
  end

  def visit_call_target_node(node) = visit_child_nodes(node).then { record(node, node.name) }
  def visit_index_target_node(node) = visit_child_nodes(node).then { record(node, :[]=) }

  private

  def find_its(node, implicit)
    case node
    when Prism::BlockNode, Prism::LambdaNode then implicit = node.parameters.nil?
    when Prism::DefNode, Prism::ClassNode, Prism::ModuleNode, Prism::SingletonClassNode then implicit = false
    when Prism::CallNode then @its[node] = true if implicit && node.name == :it && node.variable_call?
    end
    node.compact_child_nodes.each { |child| find_its(child, implicit) }
  end

  def constant?(node) = node.is_a?(Prism::ConstantReadNode) || (node.is_a?(Prism::ConstantPathNode) && (node.parent.nil? || constant?(node.parent)))
  def refer_within(node) = constant?(node) ? refer(node) : node.compact_child_nodes.each { |child| refer_within(child) }
  def refer(node) = @constants << { name: node.slice, line: node.location.start_line, owner: @owners.last || "" }

  def record(node, name, receiver = receiver_of(node.receiver))
    line = (node.respond_to?(:message_loc) && node.message_loc || node.location).start_line
    @calls << { name:, line:, owner: @owners.last || "", side: self_side, receiver:, core: core?(name, receiver), bare: node.is_a?(Prism::CallNode) && node.variable_call?, on: CORE.select { |type| type.method_defined?(name) }, **(@dsl ? { within: @dsl } : {}) }
  end

  def entity = @entities[@owners.last]
  def on_self?(node) = node.receiver.nil? || node.receiver.is_a?(Prism::SelfNode)
  def self_side = %i[instance block].include?(@side) ? @side : :class

  def dsl_of(node)
    return node.name if node.name == :aasm && on_self?(node)

    @dsl if node.receiver || %i[event transitions].include?(node.name)
  end

  def define_let(node)
    name = node.arguments&.arguments&.first&.then { |arg| text_of(arg) }
    @lets << name if name
  end

  def type_spec(node)
    options = node.arguments&.arguments&.last
    type = hash_of(options)["type"] if options.is_a?(Prism::KeywordHashNode) || options.is_a?(Prism::HashNode)
    type = type.is_a?(Prism::SymbolNode) || type.is_a?(Prism::StringNode) ? type.unescaped : nil
    @spec_types |= [type] if type || !@in_group
  end

  def block_side(node)
    return @side unless @side == :class && node.block.is_a?(Prism::BlockNode)

    { class_methods: :methods, included: :class }.fetch(node.name, :block)
  end

  def declare(node)
    args = node.arguments&.arguments || []
    names = args.grep(Prism::SymbolNode).map(&:unescaped)
    options = args.last.is_a?(Prism::KeywordHashNode) ? hash_of(args.last) : {}
    line = node.location.start_line
    case node.name
    when :include, :prepend
      entity[:includes].concat(args.map(&:slice))
      args.each { |arg| entity[:lines]["include #{arg.slice}"] ||= line }
    when :extend then entity[:extends].concat(args.map(&:slice))
    when :scope then entity[:scopes].concat(names)
    when :table_name= then entity[:table] = text_of(args.first)
    when GENERATES
      names.map! { |name| "#{text_of(options["prefix"]) || text_of(options["to"])}_#{name}" } if node.name == :delegate && options["prefix"] && !options["prefix"].is_a?(Prism::FalseNode)
      declare_association(node, names.first, options) if node.name.match?(ASSOCIATION)
      declare_enum(args, names, options) if node.name == :enum
      declare_attached(node.name, names.first, options) if node.name.match?(ATTACHED) && names.any?
      entity[:identifiers].concat(names) if node.name == :identified_by
      entity[:attributes].concat(names) if %i[attribute store_accessor].include?(node.name)
      names.concat(names.map { |name| "#{name}=" }, node.name.match?(/_attached\z/) ? [] : names.map { |name| "#{name}?" })
      entity[:instance].concat(names)
      entity[:class].concat(names) if @side == :singleton || node.name.match?(/\A[cm]attr_|class_attribute|thread_|\Aattribute\z/)
    end
  end

  def declare_association(node, name, options)
    named = options.slice(*%w[class_name through source source_type]).transform_values { |value| text_of(value) }
    dynamic = node.name == :delegated_type || (options.key?("polymorphic") && !named.key?("source_type"))
    entity[:associations][name] = { macro: node.name, dynamic:, **named } if name
    entity[:lines]["#{node.name} #{name}"] ||= node.location.start_line if name
  end

  def declare_attached(macro, name, options)
    if (count = macro[ATTACHED, 1])
      reader = "ActiveStorage::Attached::#{count.capitalize}"
      attachment, blob = %w[attachment blob].map { |kind| "#{name}_#{kind}#{"s" if count == "many"}" }
      entity[:associations][attachment] = { macro: "has_#{count}", dynamic: false, class_name: "ActiveStorage::Attachment" }
      entity[:associations][blob] = { macro: "has_#{count}", dynamic: false, class_name: "ActiveStorage::Blob", through: attachment, source: "blob" }
      entity[:scopes] << "with_attached_#{name}"
    else
      encrypted = ![NilClass, Prism::FalseNode, Prism::NilNode].include?(options["encrypted"].class)
      reader = encrypted ? "ActionText::EncryptedRichText" : "ActionText::RichText"
      entity[:associations]["rich_text_#{name}"] = { macro: "has_one", dynamic: false, class_name: reader }
      entity[:scopes].push("with_rich_text_#{name}", "with_rich_text_#{name}_and_embeds")
    end
    @readers << { owner: @owners.last, side: :instance, name:, receiver: { code: reader, literal: true } }
  end

  def declare_enum(args, names, options)
    names << options.keys.first if names.empty?
    return if names == [nil]
    %i[attributes enums].each { |list| entity[list] << names.first }
    prefix, suffix = %w[prefix suffix].map do |key|
      value = options[key] || options["_#{key}"]
      value.is_a?(Prism::TrueNode) ? names.first : text_of(value)
    end
    scopes, instance_methods = %w[scopes instance_methods].map { |key| ![Prism::FalseNode, Prism::NilNode].include?((options[key] || options["_#{key}"]).class) }
    labels_of(args[1] || options[names.first]).each do |label|
      name = [prefix, label.gsub(/[\W&&[:ascii:]]+/, "_"), suffix].compact.join("_")
      entity[:instance].push("#{name}?", "#{name}!") if instance_methods
      entity[:scopes].push(name, "not_#{name}") if scopes
    end
  end

  def labels_of(node)
    return labels_of(node.receiver) if node.is_a?(Prism::CallNode)
    return list_of(node) if node.is_a?(Prism::ArrayNode)
    node.respond_to?(:elements) ? hash_of(node).keys.compact - ENUM_OPTIONS : []
  end

  def with_writes(node)
    saved = [@locals, @ivars]
    @locals, ivars = writes_of(node)
    @ivars = @ivars.transform_values { |values| values.map { |value| value unless value.is_a?(Prism::LocalVariableReadNode) } }.merge(ivars)
    yield
  ensure
    @locals, @ivars = saved
  end

  def writes_of(root)
    found = [{}, {}]
    nodes = root.compact_child_nodes
    while (node = nodes.shift)
      case kind = node.class.name[/\w+\z/]
      when "DefNode", "ClassNode", "ModuleNode", "SingletonClassNode" then next unless kind == "DefNode" && (root.is_a?(Prism::ClassNode) || root.is_a?(Prism::ModuleNode))
      when /\A(Local|Instance)Variable(?:\w*Write|Target)Node\z/, /\A\w+ParameterNode\z|\ABlockLocal/
        scope = found[$1 == "Instance" ? 1 : 0]
        (scope[node.name] ||= []) << (kind.match?(/Variable(?:Or)?WriteNode/) ? node.value : nil) if node.respond_to?(:name)
      end
      nodes.concat(node.compact_child_nodes)
    end
    found
  end

  def returns_early?(node) = (node.is_a?(Prism::ReturnNode) && node.arguments) || node.compact_child_nodes.any? { |child| returns_early?(child) }

  def value_of(node)
    return if !node.body.is_a?(Prism::StatementsNode) || returns_early?(node)

    last = node.body.body.last
    last = last.value if last.is_a?(Prism::InstanceVariableOrWriteNode)
    receiver_of(last)
  end

  def assigned(node)
    value, *others = (node.is_a?(Prism::LocalVariableReadNode) ? @locals : @ivars)[node.name]
    return if !others.empty? || value.nil? || @following.include?(node.name)

    @following.push(node.name)
    found = receiver_of(value)
    @following.pop
    { **found, label: node.name } if found && found.keys != [:code]
  end

  def receiver_of(node)
    case node
    when nil, Prism::SelfNode then nil
    when Prism::ConstantReadNode, Prism::ConstantPathNode then { const: node.slice }
    when Prism::CallNode then @its.key?(node) ? { code: "it" } : { call: node }
    when Prism::LocalVariableReadNode, Prism::InstanceVariableReadNode then assigned(node) || { code: node.name }
    when Prism::ParenthesesNode
      body = node.body.is_a?(Prism::StatementsNode) ? node.body.body : []
      body.one? ? receiver_of(body.first) : { code: "(…)" }
    else
      literal = node.class.name[LITERAL, 1]
      literal ? { code: literal, literal: true } : { code: node.slice.lines.first.strip[0, 40] }
    end
  end

  def core?(name, receiver)
    owner = Object.const_get(receiver[:code]) if receiver&.key?(:literal)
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
    @entities[@owners.last] ||= { module: node.is_a?(Prism::ModuleNode), superclass:, includes: [], extends: [], instance: [], class: [], scopes: [], attributes: [], enums: [], identifiers: [], associations: {}, lines: {} }
    with_side(:class) { with_writes(node) { yield } }
  ensure
    @owners.pop
  end

  def with_dsl(dsl)
    saved = @dsl
    @dsl = dsl
    yield
  ensure
    @dsl = saved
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
    Prism.parse_comments(code).reverse_each { |c| code[c.location.start_character_offset...c.location.end_character_offset] = "" } if code
    code ? "#{code};" : "\n" * part.count("\n")
  end.join
end

def superclasses(node, owners = [])
  is_class = node.is_a?(Prism::ClassNode)
  owners += [node.constant_path.slice] if is_class || node.is_a?(Prism::ModuleNode)
  superclass = is_class && (Sorbet.own_base_of(node) == :struct || node.superclass&.slice)
  found = superclass ? { owners.join("::") => superclass } : {}
  node.compact_child_nodes.reduce(found) { |all, child| all.merge(superclasses(child, owners)) }
end

Sorbet.structs = ARGV.drop(2)
files = JSON.parse($stdin.read.force_encoding("UTF-8")).to_h do |file, source|
  next [file, RouteVisitor.new(JSON.parse(source)).extracted] if ARGV.first == "routes"
  next [file, InflectionVisitor.read(source).then { |read| { acronyms: read.acronyms, rules: read.rules } }] if ARGV.first == "inflections"
  next [file, superclasses(Prism.parse(source).value)] if ARGV.first == "structs"
  visitor = CallVisitor.new
  source = ruby_of(source) if file.end_with?(".erb")
  root = Prism.parse(ARGV[1] == "sorbet" ? Sorbet.strip(source) : source).value
  root.accept(visitor)
  [file, visitor.extracted]
end
puts JSON.generate(files)
