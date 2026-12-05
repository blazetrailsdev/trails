import { Error } from "./error.js";

export class MissingExecutableError extends Error {
  constructor(error: unknown = null) {
    super(`❌ The vite binary is not available. Have you installed the npm packages?

:troubleshooting:
${error ?? ""}
`);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => MissingExecutableError, null, "ViteAssets::MissingExecutableError"]]);
