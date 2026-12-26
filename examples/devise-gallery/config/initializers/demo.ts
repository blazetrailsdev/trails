import { Devise } from "@blazetrails/devise";
import { Trails } from "@blazetrails/trailties";
import { Manager, type Proxy } from "@blazetrails/warden";
import type { User } from "../../app/models/user.ts";

/**
 * Remembers the account a visitor's own failed sign-in has just locked, for the "Let the
 * lock run out" button. Only the attempt that reaches the limit counts, so that naming an
 * account someone else locked does nothing.
 */
if (!Trails.env.isProduction()) {
  Manager.beforeFailure(async (env: Record<string, unknown>, options: Record<string, unknown>) => {
    if (options.scope !== "user" || options.message !== ":locked") return;

    const warden = env["warden"] as Proxy;
    const { authenticationHash } = warden.winningStrategy as unknown as {
      authenticationHash: Record<string, unknown> | null;
    };
    if (authenticationHash == null) return;

    const klass = Devise.mappings.user.to as unknown as typeof User;
    const user = await klass.findForDatabaseAuthentication(authenticationHash);
    if (user?.failed_attempts !== klass.maximumAttempts) return;
    await warden.request.session.set("locked_out_user_id", user.id);
  });
}
