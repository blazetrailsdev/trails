import { Tags } from "../../namespaces.js";
import { isBlank, isPlainObject } from "@blazetrails/activesupport";
import { block as rbBlock, fetch } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbFSend, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";

import { FormOptionsHelper } from "../form-options-helper.js";
import { Base } from "./base.js";
import { SelectRenderer } from "./select-renderer.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include SelectRenderer, FormOptionsHelper` (tags/select.rb:7-8); the class/interface merge is how the mixins surface on the type side.
export class Select extends Base {
  private choices: unknown;
  private htmlOptions: Record<string, unknown>;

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
    this.choices = selectChoices;

    this.htmlOptions = htmlOptions;
  }

  /**
   * @inventedArm if — CONVERGEABLE output-buffer-capture-async-block-converge
   * @inventedArm then — CONVERGEABLE output-buffer-capture-async-block-converge
   */
  override render(): unknown {
    if (this.choices instanceof Promise) {
      return this.choices.then((choices) => {
        this.choices = choices;
        return this.render();
      });
    }
    const optionTagsOptions = {
      selected: fetch(
        this.options,
        "selected",
        rbBlock(() => (this.value() == null ? "" : this.value())),
      ),
      disabled: this.options["disabled"],
    };

    const optionTags = this.isGroupedChoices()
      ? this.groupedOptionsForSelect(this.choices, optionTagsOptions)
      : this.optionsForSelect(this.choices, optionTagsOptions);

    return this.selectContentTag(optionTags, this.options, this.htmlOptions);
  }

  /** @internal */
  private isGroupedChoices(): boolean {
    if (isBlank(this.choices)) return false;
    const head =
      (isPlainObject(this.choices)
        ? Object.entries(this.choices)
        : (this.choices as unknown[]))[0] ?? null;
    return rbObjRespondTo(head, "second") && Array.isArray(rbFSend(head, "second"));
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
