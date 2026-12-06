import { Tags } from "../../namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block, fetch, hashDelete } from "@blazetrails/ruby-compat/hash";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import {
  rbFSend,
  rbInspect,
  rbObjIvarDefined,
  rbObjIvarGet,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { MatchData } from "@blazetrails/ruby-compat/match-data";
import { NameError } from "@blazetrails/ruby-compat/name-error";

import { isBlank, isPresent, toParam } from "@blazetrails/activesupport";

import { ActiveModelInstanceTag } from "../active-model-helper.js";
import { FormTagHelper, type FormTagHelperHost } from "../form-tag-helper.js";
import { TagHelper } from "../tag-helper.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include ActiveModelInstanceTag, TagHelper, FormTagHelper` (tags/base.rb:7); the class/interface merge is how the mixins surface on the type side.
export class Base {
  object: unknown;
  protected _objectName: string;
  protected _methodName: string;
  protected _templateObject: FormTagHelperHost;
  protected _skipDefaultIds: unknown;
  protected _allowMethodNamesOutsideObject: unknown;
  protected _options: Record<string, unknown>;
  protected _generateIndexedNames: boolean;
  protected _autoIndex: unknown;
  private _sanitizedMethodName?: string;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    options: Record<string, unknown> = {},
  ) {
    this._objectName = objectName == null ? "" : String(objectName);
    this._methodName = String(methodName);
    this._templateObject = templateObject as FormTagHelperHost;

    let lastMatch: MatchData | null = null;
    const emptyIndex = /\[\]$/d.exec(this._objectName);
    if (emptyIndex) {
      lastMatch = new MatchData(/\[\]$/d, this._objectName, emptyIndex);
      this._objectName = this._objectName.replace(/\[\]$/, "");
    } else {
      const nestedIndex = /\[\]\]$/d.exec(this._objectName);
      if (nestedIndex) {
        lastMatch = new MatchData(/\[\]\]$/d, this._objectName, nestedIndex);
        this._objectName = this._objectName.replace(/\[\]\]$/, "]");
      }
    }
    this.object = this.retrieveObject(hashDelete(options, "object"));
    this._skipDefaultIds = hashDelete(options, "skipDefaultIds");
    this._allowMethodNamesOutsideObject = hashDelete(options, "allowMethodNamesOutsideObject");
    this._options = options;

    if (lastMatch) {
      this._generateIndexedNames = true;
      this._autoIndex = this.retrieveAutoindex(lastMatch.preMatch());
    } else {
      this._generateIndexedNames = false;
      this._autoIndex = null;
    }
  }

  render(): unknown {
    // @nie disposition=keep-as-strategy-hook rails=actionview/lib/action_view/helpers/tags/base.rb:31
    throw new NotImplementedError("Subclasses must implement a render method");
  }

  protected value(): unknown {
    if (this.object == null || this.object === false) return null;

    if (
      this._allowMethodNamesOutsideObject != null &&
      this._allowMethodNamesOutsideObject !== false
    ) {
      return rbObjRespondTo(this.object, this._methodName)
        ? rbFSend(this.object, this._methodName)
        : null;
    } else {
      return rbFSend(this.object, this._methodName);
    }
  }

  protected valueBeforeTypeCast(): unknown {
    if (this.object == null || this.object === false) return null;

    const methodBeforeTypeCast = this._methodName + "BeforeTypeCast";

    const cameFromUser = this.isValueCameFromUser();
    if (
      cameFromUser != null &&
      cameFromUser !== false &&
      rbObjRespondTo(this.object, methodBeforeTypeCast)
    ) {
      return rbFSend(this.object, methodBeforeTypeCast);
    } else {
      return this.value();
    }
  }

  protected isValueCameFromUser(): unknown {
    const methodName = `${this._methodName}CameFromUser`;
    return !rbObjRespondTo(this.object, methodName) || rbFSend(this.object, methodName);
  }

  protected retrieveObject(object: unknown): unknown {
    try {
      if (object != null && object !== false) {
        return object;
      } else if (rbObjIvarDefined(this._templateObject, `@${this._objectName}`)) {
        return rbObjIvarGet(this._templateObject, `@${this._objectName}`);
      }
      return null;
    } catch (e) {
      if (!(e instanceof NameError)) throw e;
      return null;
    }
  }

  protected retrieveAutoindex(preMatch: string): unknown {
    const object =
      this.object != null && this.object !== false
        ? this.object
        : rbObjIvarGet(this._templateObject, `@${preMatch}`);
    if (object != null && object !== false) {
      return toParam(object);
    } else {
      throw new ArgumentError(
        `object[] naming but object param and @object var don't exist or don't respond to to_param: ${rbInspect(object)}`,
      );
    }
  }

  protected addDefaultNameAndFieldForValue(
    tagValue: unknown,
    options: Record<string, unknown>,
    field: string = "id",
  ): void {
    if (tagValue == null) {
      this.addDefaultNameAndField(options, field);
    } else {
      const specifiedField = options[field];
      this.addDefaultNameAndField(options, field);

      if (isBlank(specifiedField) && isPresent(options[field])) {
        options[field] += `_${this.sanitizedValue(tagValue)}`;
      }
    }
  }

  declare protected addDefaultNameAndIdForValue: Base["addDefaultNameAndFieldForValue"];

  protected addDefaultNameAndField(options: Record<string, unknown>, field: string = "id"): void {
    const index = this.nameAndIdIndex(options);
    options["name"] = fetch(
      options,
      "name",
      block(() => this.tagName(options["multiple"], index)),
    );

    if (this.isGenerateIds()) {
      options[field] = fetch(
        options,
        field,
        block(() => this.tagId(index, hashDelete(options, "namespace"))),
      );
      const namespace = hashDelete(options, "namespace");
      if (namespace != null && namespace !== false) {
        options[field] =
          options[field] != null && options[field] !== false
            ? `${namespace}_${options[field]}`
            : namespace;
      }
    }
  }

  declare protected addDefaultNameAndId: Base["addDefaultNameAndField"];

  static {
    this.prototype.addDefaultNameAndIdForValue = this.prototype.addDefaultNameAndFieldForValue;
    this.prototype.addDefaultNameAndId = this.prototype.addDefaultNameAndField;
  }

  /** @missingRailsName objectName — PERMANENT */
  protected tagName(multiple: unknown = false, index: unknown = null): string {
    return this._templateObject.fieldName(this._objectName, this.sanitizedMethodName(), {
      multiple: multiple,
      index: index,
    });
  }

  /**
   * @missingRailsName objectName — PERMANENT
   * @missingRailsName methodName — PERMANENT
   */
  protected tagId(index: unknown = null, namespace: unknown = null): string {
    return this._templateObject.fieldId(this._objectName, this._methodName, {
      index: index,
      namespace: namespace,
    });
  }

  protected sanitizedMethodName(): string {
    return (this._sanitizedMethodName ??= this._methodName.endsWith("?")
      ? this._methodName.slice(0, -1)
      : this._methodName);
  }

  protected sanitizedValue(value: unknown): string {
    return String(value ?? "")
      .replace(/[\s.]/g, "_")
      .replace(/[^-\p{L}\p{M}\p{Nd}\p{Pc}]/gu, "")
      .toLowerCase();
  }

  protected nameAndIdIndex(options: Record<string, unknown>): unknown {
    if (Object.hasOwn(options, "index")) {
      const index = hashDelete(options, "index");
      return index != null && index !== false ? index : "";
    } else if (this._generateIndexedNames) {
      return this._autoIndex != null && this._autoIndex !== false ? this._autoIndex : "";
    }
    return null;
  }

  protected isGenerateIds(): boolean {
    return !(this._skipDefaultIds != null && this._skipDefaultIds !== false);
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the class above.
export interface Base
  extends
    ActiveModelInstanceTag,
    Omit<Included<typeof import("../tag-helper.js")>, "contentTag" | "tag">,
    Omit<Included<typeof import("../form-tag-helper.js")>, "contentTag" | "tag"> {}

include(Base, FormTagHelper);
include(Base, TagHelper);
include(Base, ActiveModelInstanceTag);

Tags.Base = Base;
