import "../../constants.helpers.generated.js";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { describe } from "vitest";
import { PaperTrail } from "../../namespaces.js";

export const InstanceMethods = {
  withVersioning<T>(block: () => T): T {
    const wasEnabled = PaperTrail.isEnabled();
    PaperTrail.enabled = true;
    return rbEnsure(block, () => {
      PaperTrail.enabled = wasEnabled;
    });
  },
};

export const ClassMethods = {
  withVersioning(block: () => void): void {
    describe("with versioning", { meta: { versioning: true } }, block);
  },
};
