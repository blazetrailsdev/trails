import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Devise } from "./namespaces.js";

type Env = Record<string, unknown>;

export class Delegator {
  call(env: Env): unknown {
    return rbProcCall(this.failureApp(env), env);
  }

  failureApp(env: Env): unknown {
    let scope: string | null | undefined;
    const wardenOptions = env["warden.options"] as { scope?: string | null } | null | undefined;
    const app =
      wardenOptions != null &&
      (scope = wardenOptions.scope) != null &&
      Devise.mappings[scope].failureApp;

    return app != null && app !== false ? app : Devise.FailureApp;
  }
}

Devise.Delegator = Delegator;
