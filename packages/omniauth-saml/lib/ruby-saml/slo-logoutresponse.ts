import type { Profile } from "@node-saml/node-saml";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { logoutResponseOptions, nodeSaml, splitRelayState } from "./node-saml.js";
import type { Settings } from "./settings.js";
import { Utils } from "./utils.js";

/** @noRailsEquivalent PERMANENT */
export class SloLogoutresponse {
  uuid = Utils.uuid();

  async create(
    settings: Settings,
    requestId: string | null = null,
    logoutMessage: string | null = null,
    params: Record<string, unknown> = {},
  ): Promise<string> {
    if (logoutMessage != null) throw new ArgumentError("A logout message cannot be sent");

    const { relayState, additionalParams, withEmptyRelayState } = splitRelayState(params);
    const saml = nodeSaml(logoutResponseOptions(settings, this.uuid));
    const request = { ID: requestId } as unknown as Profile;

    return withEmptyRelayState(
      await saml.getLogoutResponseUrlAsync(request, relayState, { additionalParams }, true),
    );
  }
}
