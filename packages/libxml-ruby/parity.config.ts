import { definePackageParityConfig } from "../parity/lib/config.js";
import { LIBXML_RUBY_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "libxml-ruby", tsRoot: "packages/libxml-ruby/lib", testRoot: "packages/libxml-ruby/test/", privates: true },
  ],
  unportedFiles: [...LIBXML_RUBY_UNPORTED_FILES],
});
