import type { Profile } from "@node-saml/node-saml";
import { logoutRequestOptions, nodeSaml, splitRelayState } from "./node-saml.js";
import type { Settings } from "./settings.js";
import { Utils } from "./utils.js";

/** @noRailsEquivalent PERMANENT */
export class Logoutrequest {
  uuid = Utils.uuid();

  async create(settings: Settings, params: Record<string, unknown> = {}): Promise<string> {
    const { relayState, additionalParams, withEmptyRelayState } = splitRelayState(params);
    const saml = nodeSaml(logoutRequestOptions(settings, this.uuid));

    return withEmptyRelayState(
      await saml.getLogoutUrlAsync(this.user(settings), relayState, { additionalParams }),
    );
  }

  private user(settings: Settings): Profile {
    const user =
      settings.nameIdentifierValue != null
        ? {
            nameID: settings.nameIdentifierValue,
            nameIDFormat: settings.nameIdentifierFormat,
            nameQualifier: settings.idpNameQualifier,
            spNameQualifier: settings.spNameQualifier,
          }
        : {
            nameID: Utils.uuid(),
            nameIDFormat: "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
          };

    return { ...user, sessionIndex: settings.sessionindex } as unknown as Profile;
  }
}
