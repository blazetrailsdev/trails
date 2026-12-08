import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { rbProcCall } from "@blazetrails/ruby-compat/object";

import { Base } from "./base.js";

export class PathTraversal extends Base {
  override async call(env: RackEnv): Promise<RackResponse> {
    const pathWas = env["PATH_INFO"] as string | null | undefined;
    try {
      if (pathWas != null && pathWas.length !== 0) env["PATH_INFO"] = this.cleanup(pathWas);
      return (await rbProcCall(this.app, env)) as RackResponse;
    } finally {
      env["PATH_INFO"] = pathWas;
    }
  }

  cleanup(path: string): string {
    const dot = ".";
    const slash = "/";
    const backslash = "\\";

    const parts: string[] = [];
    let unescaped = path.replace(/%2e/gi, dot).replace(/%2f/gi, slash).replace(/%5c/gi, backslash);
    unescaped = unescaped.replaceAll(backslash, slash);

    for (const part of unescaped.split(slash)) {
      if (part.length === 0 || part === dot) continue;

      if (part === "..") parts.pop();
      else parts.push(part);
    }

    let cleaned = slash + parts.join(slash);
    if (parts.length > 0 && /\/\.{0,2}$/m.test(unescaped)) cleaned += slash;
    return cleaned;
  }
}
