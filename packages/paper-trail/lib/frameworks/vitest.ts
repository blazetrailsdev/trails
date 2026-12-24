import { rbFSend, TopLevel } from "@blazetrails/ruby-compat/object";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import type { Base } from "@blazetrails/activerecord";
import { beforeEach, expect } from "vitest";
import { PaperTrail } from "../paper-trail.js";
import type { VersionClass } from "../version-concern.js";
import * as Helpers from "./vitest/helpers.js";

declare module "vitest" {
  interface TaskMeta {
    versioning?: boolean;
  }

  // eslint-disable-next-line unused-imports/no-unused-vars -- the interface merges with vitest's own `Matchers<R, T>`.
  interface Matchers<R, T> {
    beVersioned(): R;
    haveAVersionWith(attributes: Record<string, unknown>): Promise<R>;
    haveAVersionWithChanges(attributes: Record<string, unknown>): Promise<R>;
  }
}

/** @noRailsEquivalent PERMANENT */
export const withVersioning = Helpers.InstanceMethods.withVersioning;

/** @noRailsEquivalent PERMANENT */
export const describeWithVersioning = Helpers.ClassMethods.withVersioning;

beforeEach(({ task }) => {
  PaperTrail.enabled = false;
  PaperTrail.request().enabled = true;
  PaperTrail.request().whodunnit = null;
  if (TopLevel.Trails !== undefined) PaperTrail.request().controllerInfo = {};

  if (task.meta.versioning) PaperTrail.enabled = true;
});

expect.extend({
  beVersioned(actual: object) {
    const klass = typeof actual === "function" ? actual : actual.constructor;
    const pass = isModuleIncluded(klass, PaperTrail.Model.InstanceMethods);
    return {
      pass,
      message: () =>
        `expected ${this.utils.printReceived(actual)} ${pass ? "not to" : "to"} be versioned`,
    };
  },

  async haveAVersionWith(actual: Base, attributes: Record<string, unknown>) {
    const { versionsAssociationName: versionsAssociation } = actual.constructor;
    const pass = await (rbFSend(actual, versionsAssociation) as VersionClass)
      .whereObject(attributes)
      .isAny();
    return {
      pass,
      message: () =>
        `expected ${this.utils.printReceived(actual)} ${pass ? "not to" : "to"} ` +
        `have a version with ${this.utils.printExpected(attributes)}`,
    };
  },

  async haveAVersionWithChanges(actual: Base, attributes: Record<string, unknown>) {
    const { versionsAssociationName: versionsAssociation } = actual.constructor;
    const pass = await (rbFSend(actual, versionsAssociation) as VersionClass)
      .whereObjectChanges(attributes)
      .isAny();
    return {
      pass,
      message: () =>
        `expected ${this.utils.printReceived(actual)} ${pass ? "not to" : "to"} ` +
        `have a version with changes ${this.utils.printExpected(attributes)}`,
    };
  },
});
