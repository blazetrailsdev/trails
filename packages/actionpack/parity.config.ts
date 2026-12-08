import { definePackageParityConfig } from "../parity/lib/config.js";
import { ACTIONPACK_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "actiondispatch", tsRoot: "packages/actionpack/lib/action-dispatch", testRoot: "packages/actionpack/test/action-dispatch/", testGlobs: ["packages/actionpack/test/action-dispatch/**/*.test.ts"], privates: true },
    { name: "actioncontroller", tsRoot: "packages/actionpack/lib/action-controller", testRoot: "packages/actionpack/test/action-controller/", testGlobs: ["packages/actionpack/test/action-controller/**/*.test.ts", "packages/actionpack/test/action-dispatch/**/*.test.ts"], privates: true },
    { name: "abstractcontroller", tsRoot: "packages/actionpack/lib/abstract-controller", testRoot: "packages/actionpack/test/abstract-controller/", testGlobs: ["packages/actionpack/test/abstract-controller/**/*.test.ts"], privates: true },
    { name: "actionpackversion", tsRoot: "packages/actionpack/lib/action-pack", privates: true },
  ],
  unportedFiles: [...ACTIONPACK_UNPORTED_FILES],
});
