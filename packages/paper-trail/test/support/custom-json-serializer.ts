import { isBlank } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";

const { JSON } = PaperTrail.Serializers;

function isHash(object: unknown): object is Record<string, unknown> {
  return typeof object === "object" && object !== null && !Array.isArray(object);
}

export const CustomJsonSerializer = {
  ...JSON,

  load(string: string | null): unknown {
    const parsedValue = JSON.load(string);
    return isHash(parsedValue)
      ? Object.fromEntries(
          Object.entries(parsedValue).filter(([k, v]) => !(isBlank(k) || isBlank(v))),
        )
      : parsedValue;
  },

  dump(object: unknown): string {
    return isHash(object)
      ? JSON.dump(
          Object.fromEntries(
            (object instanceof Map ? [...object] : Object.entries(object)).filter(
              ([, v]) => v != null,
            ),
          ),
        )
      : JSON.dump(object);
  },
};
