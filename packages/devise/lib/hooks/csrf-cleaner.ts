import { Tryable } from "@blazetrails/activesupport";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Manager, type Proxy } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";

Manager.afterAuthentication(async (_record: unknown, warden: Proxy, _options: unknown) => {
  const winningStrategy = warden.winningStrategy as { isCleanUpCsrf?(): boolean } | null;
  const cleanUpForWinningStrategy =
    !rbObjRespondTo(winningStrategy, "isCleanUpCsrf") || winningStrategy!.isCleanUpCsrf!();
  if (Devise.cleanUpCsrfTokenOnAuthentication && cleanUpForWinningStrategy) {
    const request = warden.request as unknown as {
      resetCsrfToken?(): Promise<void>;
      session: object;
    };
    if (rbObjRespondTo(request, "resetCsrfToken")) {
      await request.resetCsrfToken!();
    } else {
      await Tryable.try(
        request.session as { delete(key: string): unknown },
        "delete",
        "_csrf_token",
      );
    }
  }
});
