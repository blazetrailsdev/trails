import { AUTH_SANITIZER } from "./auth-sanitizer.js";

export const FilteredAttributes = AUTH_SANITIZER.FilteredAttributes;
export type FilteredAttributes = InstanceType<typeof AUTH_SANITIZER.FilteredAttributes>;
