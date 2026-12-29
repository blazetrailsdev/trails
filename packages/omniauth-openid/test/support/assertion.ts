import openid from "openid";
import { getCrypto } from "@blazetrails/ruby-compat/crypto-adapter";
import { Utils } from "@blazetrails/rack";
import type { Store } from "../../lib/rack/openid.js";

const OPENID2 = "http://specs.openid.net/auth/2.0";
const ENDPOINT = "http://provider.example/server";
const SECRET = "c2VjcmV0";

type Npm = {
  saveDiscoveredInformation(key: string, provider: object, callback: () => void): void;
};

let nonce = 0;

export async function signedAssertion(
  store: Store,
  returnTo: string,
  claimedId: string,
  extension: Record<string, string> = {},
  unsigned: Record<string, string> = {},
  unsignedFields: string[] = [],
): Promise<string> {
  const provider = { version: OPENID2, endpoint: ENDPOINT };
  const claimedIdentifier = claimedId.split("#")[0];
  await store.saveAssociation(provider, "sha256", "handle", SECRET, 60);
  (openid as unknown as Npm).saveDiscoveredInformation(
    claimedIdentifier,
    { ...provider, claimedIdentifier, discovery: 2 },
    () => undefined,
  );

  for (;;) {
    const fields: Record<string, string> = {
      op_endpoint: ENDPOINT,
      claimed_id: claimedId,
      identity: claimedId,
      return_to: returnTo,
      response_nonce: `${new Date().toISOString().slice(0, 19)}Z+${++nonce}`,
      assoc_handle: "handle",
      ...extension,
    };
    const signed = Object.keys(fields).filter((field) => !unsignedFields.includes(field));
    const message = signed.map((field) => `${field}:${fields[field]}\n`).join("");
    const sig = getCrypto()
      .createHmac("sha256", new TextEncoder().encode("secret"))
      .update(message)
      .digest("base64");
    if (!sig.includes("+")) continue;

    const params = Object.entries({
      ns: OPENID2,
      mode: "id_res",
      ...fields,
      ...unsigned,
      signed: signed.join(","),
      sig,
    }).map(([key, value]) => [`openid.${key}`, value]);
    return Utils.buildQuery(Object.fromEntries(params)).replaceAll("%2B", "+");
  }
}
