import type { Profile } from "@node-saml/node-saml";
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
    logoutMessage ??= "Successfully Signed Out";

    const { relayState, additionalParams, withEmptyRelayState } = splitRelayState(params);
    const saml = nodeSaml(logoutResponseOptions(settings, this.uuid), logoutMessage);
    const request = { ID: requestId } as unknown as Profile;

    return withEmptyRelayState(
      await saml.getLogoutResponseUrlAsync(request, relayState, { additionalParams }, true),
    );
  }
}
