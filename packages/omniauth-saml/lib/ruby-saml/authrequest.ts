import { authnRequestOptions, nodeSaml, splitRelayState } from "./node-saml.js";
import type { Settings } from "./settings.js";
import { Utils } from "./utils.js";

/** @noRailsEquivalent PERMANENT */
export class Authrequest {
  uuid = Utils.uuid();

  async create(settings: Settings, params: Record<string, unknown> = {}): Promise<string> {
    const { relayState, additionalParams, withEmptyRelayState } = splitRelayState(params);
    const saml = nodeSaml(authnRequestOptions(settings, this.uuid));

    return withEmptyRelayState(await saml.getAuthorizeUrlAsync(relayState, { additionalParams }));
  }
}
