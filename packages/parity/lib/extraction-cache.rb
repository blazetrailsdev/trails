# frozen_string_literal: true

require "fileutils"
require "json"

class ExtractionCache
  def initialize(lockfile)
    config = JSON.parse(ENV.fetch("EXTRACTION_CACHE_JSON", "{}"))
    @root = config["root"]
    @entries = config.fetch("entries", {})
    @lockfile = lockfile
    @refs = {}
  end

  def ref(source)
    @refs[source] = locked_ref(source)
  end

  def read(package)
    @refs = {}
    file = @entries[package]
    file && entry_value(file)
  end

  def write(package, value)
    body = JSON.generate({ ruby: RUBY_VERSION, refs: @refs, value: value })
    file = @entries[package]
    publish(file, body) if file
    JSON.parse(body, symbolize_names: true)[:value]
  end

  private

  def locked_ref(source)
    @lock ||= JSON.parse(File.read(@lockfile))
    @lock.dig("sources", source, "ref")
  end

  def entry_value(file)
    entry = JSON.parse(File.read(file, encoding: "UTF-8"), symbolize_names: true)
    return unless entry.is_a?(Hash) && entry[:ruby] == RUBY_VERSION
    return unless entry[:refs].all? { |source, ref| locked_ref(source.to_s) == ref }

    touch(file)
    entry[:value]
  rescue JSON::ParserError, SystemCallError
    nil
  end

  def touch(file)
    File.utime(nil, nil, file)
  rescue SystemCallError
    nil
  end

  def publish(file, body)
    return if body.include?("#{@root}/")

    FileUtils.mkdir_p(File.dirname(file))
    partial = "#{file}.tmp-#{Process.pid}"
    File.write(partial, body)
    File.rename(partial, file)
  rescue SystemCallError
    nil
  end
end
