import type { VersionClass, VersionRecord } from "@blazetrails/paper-trail";

export class CustomObjectChangesAdapter {
  diff(changes: unknown): unknown {
    return changes;
  }

  loadChangeset(version: VersionRecord): unknown {
    return version.changeset();
  }

  whereAttributeChanges(klass: VersionClass, attribute: string): unknown {
    return klass.where(attribute);
  }

  whereObjectChanges(klass: VersionClass, attributes: Record<string, unknown>): unknown {
    return klass.where(attributes);
  }

  whereObjectChangesFrom(klass: VersionClass, attributes: Record<string, unknown>): unknown {
    return klass.where(attributes);
  }

  whereObjectChangesTo(klass: VersionClass, attributes: Record<string, unknown>): unknown {
    return klass.where(attributes);
  }
}
