# frozen_string_literal: true

require "json"
require "prism"
require_relative "fetch-gem"

%w[bigdecimal date digest erb ipaddr logger net/http openssl pathname securerandom set tempfile time uri yaml].each do |lib|
  require lib
rescue LoadError
  nil
end

class DefinitionVisitor < Prism::Visitor
  attr_reader :constants, :methods, :defs

  def initialize
    super
    @owners = []
    @constants = []
    @methods = []
    @defs = 0
    @is_module = false
    @is_reopened = false
  end

  def visit_module_node(node) = with_owner(node, true) { super }
  def visit_class_node(node) = with_owner(node, false) { super }

  def visit_singleton_class_node(node)
    saved = @is_module
    @is_module = @is_reopened
    super
  ensure
    @is_module = saved
  end

  def visit_def_node(node)
    @defs += 1
    @methods << node.name if @is_module && (node.receiver.nil? || @is_reopened)
    super
  end

  def visit_alias_method_node(node)
    @methods << node.new_name.unescaped if @is_module && node.new_name.is_a?(Prism::SymbolNode)
    super
  end

  def visit_call_node(node)
    name = node.arguments&.arguments&.first
    @methods << name.unescaped if @is_module && node.name == :alias_method && (name.is_a?(Prism::SymbolNode) || name.is_a?(Prism::StringNode))
    super
  end

  def visit_constant_write_node(node)
    @constants << [@owners.last, node.name].compact.join("::")
    super
  end

  private

  def with_owner(node, is_module)
    saved = [@is_module, @is_reopened]
    name = node.constant_path.slice
    @owners.push(name.start_with?("::") ? name.delete_prefix("::") : [@owners.last, name].compact.join("::"))
    @constants << @owners.last
    @is_reopened = !is_module && node.superclass.nil? && @owners.last.start_with?("ActiveRecord::")
    @is_module = is_module || @is_reopened
    yield
  ensure
    @owners.pop
    @is_module, @is_reopened = saved
  end
end

class GemSources
  def initialize(root, cache)
    @root = root
    @cache = cache
    @homes = Dir.glob(File.join(root, "vendor/bundle/ruby/*")) + Gem.path
  end

  def find(name, version, type, remotes, revision, is_fetched)
    case type
    when "PATH" then holding(name, File.expand_path(remotes.first, @root))
    when "GIT"
      repo = "#{File.basename(remotes.first, ".git")}-#{revision.to_s[0, 12]}"
      @homes.filter_map { |home| holding(name, File.join(home, "bundler/gems", repo)) }.first
    when "GEM"
      return if version.nil?

      dirs = @homes.map { |home| File.join(home, "gems") } << @cache
      installed(dirs, "#{name}-#{version}") || (fetch(name, version, remotes) if is_fetched)
    end
  end

  private

  def holding(name, dir) = Dir.glob("{,*/}#{name}.gemspec", base: dir).first&.then { |spec| File.dirname(File.join(dir, spec)) }

  def installed(dirs, full_name)
    dirs.flat_map { |dir| Dir.glob("#{full_name}{,-*}", base: dir).sort.map { |found| File.join(dir, found) } }.find { |dir| source?(dir) }
  end

  def source?(dir) = Dir.glob("{lib,app}/**/*.*", base: dir).any?

  def fetch(name, version, remotes)
    target = File.join(@cache, "#{name}-#{version}")
    GemFetch.into(target) { |source| GemFetch.unpack(name, version, remotes, source) }
    target
  rescue Gem::Exception, SystemCallError
    nil
  end
end

def plain(name) = name.delete("-_").downcase

def is_ruby?(constant)
  constant.split("::").inject(Object) do |owner, name|
    return false unless owner.is_a?(Module) && owner.const_defined?(name, false)
    return true if owner.autoload?(name)

    owner.const_get(name, false)
  end
  true
rescue NameError
  false
end

def read_gem(name, dir)
  visitor = DefinitionVisitor.new
  files = Dir.glob("{lib,app}/**/*.rb", base: dir).grep_v(%r{/templates/})
  files.each { |file| Prism.parse_file(File.join(dir, file)).value.accept(visitor) }
  constants = visitor.constants.uniq.reject { |constant| is_ruby?(constant) && plain(constant[/\A\w+/]) != plain(name) }
  native = Dir.glob("{ext/**/extconf.rb,lib/**/*.{so,bundle}}", base: dir).any?
  { files: files.size, defs: visitor.defs, native:, constants:, methods: visitor.methods.uniq }
end

sources = GemSources.new(*ARGV)
gems = Queue.new(JSON.parse($stdin.read).to_a).close
dirs = Array.new(8) do
  Thread.new do
    found = []
    while (name, locked = gems.pop)
      found << [name, sources.find(name, *locked)]
    end
    found
  end
end
puts JSON.generate(dirs.flat_map(&:value).to_h { |name, dir| [name, dir && read_gem(name, dir)] })
