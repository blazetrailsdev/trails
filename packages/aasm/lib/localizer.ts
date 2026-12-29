import { constDefined, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Event } from "./core/event.js";
import type { State } from "./core/state.js";
import type { AASMClass } from "./namespaces.js";

interface I18nModule {
  translate(key: string | undefined, options: object): string;
  MissingTranslationData: abstract new (...args: never) => Error;
}

interface Inflector {
  underscore(word: string): string;
}

type NamedClass = AASMClass & { modelName: { i18nKey?: string }; i18nScope?: string };

export class Localizer {
  humanEventName(klass: AASMClass, event: string | Event): string {
    const checklist = this.ancestorsList(klass).reduce<string[]>((list, ancestor) => {
      list.push(`${this.i18nScope(klass)}.events.${this.i18nKlass(ancestor)}.${event.toString()}`);
      return list;
    }, []);
    return (
      this.translateQueue(checklist) ??
      this._i18n().translate(checklist.shift(), { default: this.defaultDisplayName(event) })
    );
  }

  humanStateName(klass: AASMClass, state: State): string {
    const checklist = this.ancestorsList(klass).reduce<string[]>((list, ancestor) => {
      list.push(this.itemFor(klass, state, ancestor));
      list.push(this.itemFor(klass, state, ancestor, { oldStyle: true }));
      return list;
    }, []);
    return (
      this.translateQueue(checklist) ??
      this._i18n().translate(checklist.shift(), { default: this.defaultDisplayName(state) })
    );
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _i18n(): I18nModule {
    return constGet(Object, "I18n") as I18nModule;
  }

  /** @internal */
  private itemFor(
    klass: AASMClass,
    state: State,
    ancestor: NamedClass,
    options: { oldStyle?: boolean } = {},
  ): string {
    const separator = options.oldStyle ? "." : "/";
    return (
      `${this.i18nScope(klass)}.attributes.${this.i18nKlass(ancestor)}.` +
      `${klass.aasm(state.stateMachine.name).attributeName()}${separator}${state.name}`
    );
  }

  /** @internal */
  private translateQueue(checklist: string[]): string | null {
    for (let i = checklist.length - 1; i > 0; i--) {
      try {
        return this._i18n().translate(checklist.shift(), { raise: true });
      } catch (e) {
        if (!(e instanceof this._i18n().MissingTranslationData)) throw e;
      }
    }
    return null;
  }

  /** @internal */
  private i18nScope(klass: AASMClass): string {
    return rbObjRespondTo(klass, "i18nScope") ? (klass as NamedClass).i18nScope! : "activerecord";
  }

  /** @internal */
  private i18nKlass(klass: NamedClass): string {
    return rbObjRespondTo(klass.modelName, "i18nKey")
      ? klass.modelName.i18nKey!
      : (constGet(Object, "ActiveSupport::Inflector") as Inflector).underscore(klass.name);
  }

  /** @internal */
  private ancestorsList(klass: AASMClass): NamedClass[] {
    const base = constDefined(Object, "ActiveRecord::Base")
      ? constGet(Object, "ActiveRecord::Base")
      : null;
    return (rbModAncestors(klass) as NamedClass[]).filter(
      (ancestor) =>
        typeof ancestor === "function" &&
        rbObjRespondTo(ancestor, "modelName") &&
        ancestor !== base,
    );
  }

  /** @internal */
  private defaultDisplayName(object: string | Event | State): string {
    if (typeof object !== "string") {
      return object.defaultDisplayName;
    } else {
      return capitalize(object.replaceAll("_", " "), []);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Localizer, null, "AASM::Localizer"]]);
