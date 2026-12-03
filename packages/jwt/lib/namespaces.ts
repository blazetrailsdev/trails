import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

type Namespace = { name: string } & Record<string, unknown>;

export const JWT: Namespace = { name: "JWT" };
/** @noRailsEquivalent PERMANENT */
export const Claims: Namespace = { name: "JWT::Claims" };
export const JWA: Namespace = { name: "JWT::JWA" };

constSet(TopLevel, "JWT", JWT);
constSet(JWT, "Claims", Claims);
constSet(JWT, "JWA", JWA);
