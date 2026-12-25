import { Gem } from "@blazetrails/ruby-compat/gem";
import { RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";

export const VERSION = "1.5.1";

export const REQUIRED_RUBY_VERSION = "2.6";
export const NEXT_REQUIRED_RUBY_VERSION = "3.0";

export const REQUIRED_RAILS_VERSION = "5.2";
export const NEXT_REQUIRED_RAILS_VERSION = "6.1.0";

export function isDeprecatedRubyVersion(): boolean {
  return new Gem.Version(RUBY_VERSION).compare(new Gem.Version(NEXT_REQUIRED_RUBY_VERSION))! < 0;
}
