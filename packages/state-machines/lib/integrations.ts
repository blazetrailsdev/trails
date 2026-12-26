import { isModuleObject } from "@blazetrails/ruby-compat/classpath";
import { IntegrationError, IntegrationNotFound } from "./error.js";
import type { IntegrationModule } from "./integrations/base.js";
import { StateMachines } from "./namespaces.js";

let _integrations: IntegrationModule[] = [];

export const Integrations = {
  register(nameOrModule: unknown): true {
    if (
      nameOrModule != null &&
      (typeof nameOrModule === "object" || typeof nameOrModule === "function") &&
      isModuleObject(nameOrModule)
    ) {
      this.add(nameOrModule as IntegrationModule);
    } else {
      throw new IntegrationError();
    }
    return true;
  },

  reset(): void {
    _integrations = [];
  },

  get integrations(): readonly IntegrationModule[] {
    return _integrations;
  },

  get list(): readonly IntegrationModule[] {
    return _integrations;
  },

  match(klass: object): IntegrationModule | null {
    return this.integrations.find((integration) => integration.matches(klass)) ?? null;
  },

  matchAncestors(ancestors: readonly object[]): IntegrationModule | null {
    return this.integrations.find((integration) => integration.matchesAncestors(ancestors)) ?? null;
  },

  findByName(name: string): IntegrationModule {
    const found = this.integrations.find((integration) => integration.integrationName() === name);
    if (found === undefined) throw new IntegrationNotFound(name);
    return found;
  },

  /** @internal */
  add(integration: IntegrationModule): void {
    if (typeof integration.integrationName !== "function") return;

    if (!_integrations.includes(integration)) _integrations.unshift(integration);
  },
};
StateMachines.Integrations = Integrations;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Integrations, null, "StateMachines::Integrations"]]);
