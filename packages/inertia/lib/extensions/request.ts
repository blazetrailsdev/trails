import { stringSplit } from "@blazetrails/ruby-compat/string/split";

export interface InertiaRequest {
  isInertia(): boolean;
  isInertiaPartial(): boolean;
  isInertiaPrecognitive(): boolean;
  inertiaPrecognitiveValidateOnly(): string[] | null;
}

interface InertiaRequestHost {
  isKey(name: string): boolean;
  headers: { get(name: string): unknown };
}

export const InertiaRequest = {
  isInertia(this: InertiaRequestHost): boolean {
    return this.isKey("HTTP_X_INERTIA");
  },

  isInertiaPartial(this: InertiaRequestHost): boolean {
    return this.isKey("HTTP_X_INERTIA_PARTIAL_COMPONENT");
  },

  isInertiaPrecognitive(this: InertiaRequestHost): boolean {
    return this.headers.get("Precognition") === "true";
  },

  inertiaPrecognitiveValidateOnly(this: InertiaRequestHost): string[] | null {
    const keys = this.headers.get("Precognition-Validate-Only") as string | null | undefined;
    return keys == null ? null : stringSplit(keys, ",").map((key) => key.trim());
  },
};

declare module "@blazetrails/actionpack" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Request extends InertiaRequest {}
}
