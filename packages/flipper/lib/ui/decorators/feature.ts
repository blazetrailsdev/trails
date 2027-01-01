import { Utils } from "@blazetrails/rack";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import type { Feature as FlipperFeature } from "../../feature.js";
import { Util } from "../util.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the members `SimpleDelegator#method_missing` forwards.
export interface Feature extends Omit<FlipperFeature, "toString" | "inspect"> {}

export class Feature extends SimpleDelegator {
  static readonly StateSortMap = Object.freeze({
    on: 1,
    conditional: 2,
    off: 3,
  });

  description: string | null = null;

  actorNames: Record<string, string> | null = null;

  get feature(): FlipperFeature {
    return this.__getobj__() as FlipperFeature;
  }

  async colorClass(): Promise<string> {
    switch (await this.feature.state()) {
      case "on":
        return "bg-success";
      case "off":
        return "bg-danger";
      case "conditional":
        return "bg-warning";
    }
  }

  /** @missingRailsCall count — PERMANENT */
  async gatesInWords(): Promise<string> {
    const feature = this.feature;
    if (await feature.booleanValue()) return "Fully Enabled";

    const statuses: string[] = [];

    const actorsValue = await feature.actorsValue();
    if (actorsValue.size > 0) {
      const title = Utils.escapeHtml(Util.toSentence([...actorsValue]));
      statuses.push(
        `<span data-toggle="tooltip" data-placement="bottom" title="${title}">` +
          Util.pluralize(actorsValue.size, "actor", "actors") +
          "</span>",
      );
    }

    const groupsValue = await feature.groupsValue();
    if (groupsValue.size > 0) {
      const title = Utils.escapeHtml(Util.toSentence([...groupsValue]));
      statuses.push(
        `<span data-toggle="tooltip" data-placement="bottom" title="${title}">` +
          Util.pluralize(groupsValue.size, "group", "groups") +
          "</span>",
      );
    }

    const percentageOfActorsValue = await feature.percentageOfActorsValue();
    if (percentageOfActorsValue > 0) {
      statuses.push(`${percentageOfActorsValue}% of actors`);
    }

    const percentageOfTimeValue = await feature.percentageOfTimeValue();
    if (percentageOfTimeValue > 0) {
      statuses.push(`${percentageOfTimeValue}% of time`);
    }

    if ((await feature.expressionValue()) != null) statuses.push("an expression");

    return Util.toSentence(statuses);
  }

  async gateStateTitle(): Promise<string> {
    switch (await this.feature.state()) {
      case "on":
        return "Fully enabled";
      case "conditional":
        return "Conditionally enabled";
      default:
        return "Disabled";
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async compareTo(other: Feature): Promise<number | null> {
    const state = await this.state();
    const otherState = await other.state();
    if (state === otherState) {
      return cmp(this.key, other.key);
    } else {
      return cmp(Feature.StateSortMap[state], Feature.StateSortMap[otherState]);
    }
  }
}
