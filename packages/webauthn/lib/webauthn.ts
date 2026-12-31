import "./json-serializer.js";
import "./configuration.js";
import "./credential.js";
import "./credential-creation-options.js";
import "./credential-request-options.js";
import "./version.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { WebAuthn } from "./namespaces.js";

export const TYPE_PUBLIC_KEY = "public-key";

export function generateUserId(): string {
  return WebAuthn.configuration().encoder.encode(SecureRandom.randomBytes(64));
}

export { generateUserId as generateUserHandle };

constSet(WebAuthn, "TYPE_PUBLIC_KEY", TYPE_PUBLIC_KEY);
WebAuthn.generateUserId = generateUserId;
WebAuthn.generateUserHandle = generateUserId;
