# frozen_string_literal: true

require "fileutils"
require "json"

# The per-package entries of the two Ruby extractors. EXTRACTION_CACHE_JSON, from
# extraction-cache.ts, names the checkout's `root` and each package's entry file,
# whose name is the key of all the caller can know the extraction reads. The rest
# is recorded in the entry and compared when it is read: the Ruby that parsed the
# sources, and each `ref` of the lockfile the extraction asked for.
class ExtractionCache
  def initialize(lockfile)
    config = JSON.parse(ENV.fetch("EXTRACTION_CACHE_JSON", "{}"))
    @root = config["root"]
    @entries = config.fetch("entries", {})
    @lockfile = lockfile
    @refs = {}
  end

  # The ref the lockfile pins `source` at, recorded as read by the running extraction.
  def ref(source)
    @refs[source] = locked_ref(source)
  end

  # The entry of `package`, or nil where its extraction has to run.
  def read(package)
    @refs = {}
    file = @entries[package]
    file && entry_value(file)
  end

  # Records `value`, extracted since the `read`, and answers it as `read` will.
  def write(package, value)
    body = JSON.generate({ ruby: RUBY_VERSION, refs: @refs, value: value })
    file = @entries[package]
    publish(file, body) if file
    JSON.parse(body)["value"]
  end

  private

  def locked_ref(source)
    @lock ||= JSON.parse(File.read(@lockfile))
    @lock.dig("sources", source, "ref")
  end

  def entry_value(file)
    entry = JSON.parse(File.read(file, encoding: "UTF-8"))
    return unless entry["ruby"] == RUBY_VERSION
    return unless entry["refs"].all? { |source, ref| locked_ref(source) == ref }

    File.utime(nil, nil, file)
    entry["value"]
  rescue JSON::ParserError, SystemCallError
    nil
  end

  # Every worktree reads the entry, so one that names this checkout is not written.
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
