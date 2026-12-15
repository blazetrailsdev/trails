import { Tags } from "../../namespaces.js";
import { isBlank, isPlainObject } from "@blazetrails/activesupport";
import { block as rbBlock, fetch } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbFSend, rtest } from "@blazetrails/ruby-compat/object";
import { Enumerable } from "@blazetrails/ruby-compat/enumerable";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";

import { FormOptionsHelper } from "../form-options-helper.js";
import { Base } from "./base.js";
import { SelectRenderer } from "./select-renderer.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include SelectRenderer, FormOptionsHelper` (tags/select.rb:7-8); the class/interface merge is how the mixins surface on the type side.
export class Select extends Base {
  private _choices: unknown;
  private _htmlOptions: Record<string, unknown>;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    choices: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
    block?: () => unknown,
  ) {
    super(objectName, methodName, templateObject, options);
    let selectChoices: unknown = block
      ? (templateObject as { capture(b: () => unknown): unknown }).capture(() => {
          const yielded = block();
          return rtest(yielded) ? yielded : "";
        })
      : choices;
    if (selectChoices instanceof Range) selectChoices = selectChoices.toA();
    this._choices = selectChoices;

    this._htmlOptions = htmlOptions;
  }

  /**
   * @inventedArm if — CONVERGEABLE helper-async-block-promise-arms
   * @inventedArm then — CONVERGEABLE helper-async-block-promise-arms
   */
  override render(): unknown {
    if (this._choices instanceof Promise) {
      return this._choices.then((choices) => {
        this._choices = choices;
        return this.render();
      });
    }
    const optionTagsOptions = {
      selected: fetch(
        this._options,
        "selected",
        rbBlock(() => (this.value() == null ? "" : this.value())),
      ),
      disabled: this._options["disabled"],
    };

    const optionTags = this.isGroupedChoices()
      ? this.groupedOptionsForSelect(this._choices, optionTagsOptions)
      : this.optionsForSelect(this._choices, optionTagsOptions);

    return this.selectContentTag(optionTags, this._options, this._htmlOptions);
  }

  /** @internal */
  private isGroupedChoices(): boolean {
    if (isBlank(this._choices)) return false;

    const firstChoice =
      (isPlainObject(this._choices)
        ? Object.entries(this._choices)
        : (this._choices as unknown[]))[0] ?? null;
    if (
      !Array.isArray(firstChoice) &&
      !(
        firstChoice != null &&
        typeof firstChoice === "object" &&
        isModuleIncluded(firstChoice.constructor, Enumerable)
      )
    ) {
      return false;
    }

    return Array.isArray(
      Array.isArray(firstChoice) ? (firstChoice[1] ?? null) : rbFSend(firstChoice, "second"),
    );
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the class above.
export interface Select {
  /** @internal */
  selectContentTag(
    optionTags: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ): unknown;
  optionsForSelect(container: unknown, selected?: unknown): unknown;
  groupedOptionsForSelect(groupedOptions: unknown, selectedKey?: unknown): unknown;
}

include(Select, SelectRenderer);
include(Select, FormOptionsHelper);

Tags.Select = Select;
