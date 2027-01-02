import { Devise } from "@blazetrails/devise";

/** Where the routes of the everything account's providers start. Devise's own are for `User`. */
export const EVERYTHING_PATH_PREFIX = "/everythings/auth";

type Configs = Record<string, { options: { pathPrefix?: unknown } }>;

/** The providers that sign in to an everything account, which are those that are set up. */
export function everythingProviders(): string[] {
  return Object.entries(Devise.omniauthConfigs as Configs)
    .filter(([, { options }]) => options.pathPrefix === EVERYTHING_PATH_PREFIX)
    .map(([name]) => name);
}
