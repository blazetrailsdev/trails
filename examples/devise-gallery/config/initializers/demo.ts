import { Devise } from "@blazetrails/devise";
import { Trails } from "@blazetrails/trailties";
import { Manager, type Proxy } from "@blazetrails/warden";
import type { User } from "../../app/models/user.ts";

if (!Trails.env.isProduction()) {
  Manager.beforeFailure(async (env: Record<string, unknown>, options: Record<string, unknown>) => {
    if (options.scope !== "user" || options.message !== ":locked") return;

    const warden = env["warden"] as Proxy;
    const strategy = warden.winningStrategy as {
      authenticationHash?: Record<string, unknown>;
    } | null;
    const authenticationHash = strategy?.authenticationHash;
    if (authenticationHash == null) return;

    const klass = Devise.mappings.user.to as unknown as typeof User;
    const user = await klass.findForDatabaseAuthentication(authenticationHash);
    if (user?.failed_attempts !== klass.maximumAttempts) return;
    await warden.request.session.set("locked_out_user", {
      id: user.id,
      locked_at: user.locked_at!.iso8601(6),
    });
  });
}
