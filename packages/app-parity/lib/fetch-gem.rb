# frozen_string_literal: true

require "digest"
require "fileutils"
require "rubygems/package"
require "rubygems/remote_fetcher"
require "tmpdir"

module GemFetch
  GIT_ENV = %w[GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE].to_h { |name| [name, nil] }

  module_function

  def run(name:, version:, type:, remotes:, revision:, target:, sha:)
    into(target) do |source|
      found = type == "GIT" ? clone(remotes.first, revision, source) : unpack(name, version, remotes, source)
      abort "#{name} #{version} has the sha #{found}, but #{sha} is recorded" unless [nil, found].include?(sha)
      abort "#{target} is not #{name} #{version} as released: remove it to fetch it again" if File.directory?(target) && tree(target) != tree(source)
      found
    end
  rescue Gem::Exception, SystemCallError => e
    abort "could not download #{name} #{version}: #{e.message}"
  end

  def into(target)
    FileUtils.mkdir_p(File.dirname(target))
    Dir.mktmpdir(nil, File.dirname(target)) do |dir|
      source = File.join(dir, "source")
      sha = yield source
      File.rename(source, target) unless File.directory?(target)
      sha
    end
  end

  def tree(dir)
    files = Dir.glob("**/*", File::FNM_DOTMATCH, base: dir).select { |file| File.file?(File.join(dir, file)) }
    files.to_h { |file| [file, Digest::SHA256.file(File.join(dir, file)).hexdigest] }
  end

  def unpack(name, version, remotes, source)
    file = "#{source}.gem"
    File.binwrite(file, download("gems/#{name}-#{version}.gem", remotes))
    Gem::Package.new(file).extract_files(source)
    Digest::SHA256.file(file).hexdigest
  end

  def clone(remote, revision, source)
    FileUtils.mkdir_p(source)
    git = ->(*args) { system(GIT_ENV, "git", "-C", source, *args, out: :err) }
    is_cloned = git.call("init", "--quiet") &&
      (git.call("fetch", "--quiet", "--depth=1", "--", remote, revision) ||
        git.call("fetch", "--quiet", "--", remote, "+refs/*:refs/remotes/origin/*")) &&
      git.call("checkout", "--quiet", "--detach", revision)
    abort "could not clone #{remote} at #{revision}" unless is_cloned
    FileUtils.rm_rf(File.join(source, ".git"))
    revision
  end

  def download(path, remotes)
    remotes.each_with_index do |remote, i|
      return Gem::RemoteFetcher.fetcher.fetch_path(Gem::Uri.new("#{remote.chomp("/")}/#{path}"))
    rescue Gem::RemoteFetcher::FetchError
      raise if i == remotes.size - 1
    end
  end
end
