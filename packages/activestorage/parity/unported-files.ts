import type { UnportedFile } from "../../parity/lib/unported-files/types.js";

const JAVASCRIPT_PACKAGE =
  "PERMANENT: tests the browser JavaScript, a non-goal of RFC 0209-activestorage-port (published upstream as @rails/activestorage).";

export const ACTIVESTORAGE_UNPORTED_FILES: UnportedFile[] = [
  { testFile: "javascript_package_test.rb", package: "activestorage", reason: JAVASCRIPT_PACKAGE },
];
