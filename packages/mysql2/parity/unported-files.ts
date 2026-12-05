import type { UnportedFile } from "../../parity/lib/unported-files/types.js";

const NOT_CALLED = "not called by activerecord";

export const MYSQL2_UNPORTED_FILES: UnportedFile[] = [
  { pattern: "/em.rb", package: "mysql2", reason: NOT_CALLED },
  { pattern: "/field.rb", package: "mysql2", reason: NOT_CALLED },
  { pattern: "/mysql2.rb", package: "mysql2", reason: NOT_CALLED },
];
