import { Tags } from "../../namespaces.js";
import { type SafeBuffer } from "@blazetrails/activesupport";
import { block as rbBlock, fetch } from "@blazetrails/ruby-compat/hash";
import { include } from "@blazetrails/ruby-compat/include";

import { FormOptionsHelper } from "../form-options-helper.js";
import { Base } from "./base.js";
import { SelectRenderer } from "./select-renderer.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include SelectRenderer, FormOptionsHelper` (tags/grouped_collection_select.rb:6-7); the class/interface merge is how the mixins surface on the type side.
export class GroupedCollectionSelect extends Base {
  private collection: unknown;
  private groupMethod: unknown;
  private groupLabelMethod: unknown;
  private optionKeyMethod: unknown;
  private optionValueMethod: unknown;
  private htmlOptions: Record<string, unknown>;

  constructor(
    objectName: unknown,
    methodName: unknown,
    templateObject: unknown,
    collection: unknown,
    groupMethod: unknown,
    groupLabelMethod: unknown,
    optionKeyMethod: unknown,
    optionValueMethod: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ) {
    super(objectName, methodName, templateObject, options);
    this.collection = collection;
    this.groupMethod = groupMethod;
    this.groupLabelMethod = groupLabelMethod;
    this.optionKeyMethod = optionKeyMethod;
    this.optionValueMethod = optionValueMethod;
    this.htmlOptions = htmlOptions;
  }

  override render(): unknown {
    const optionTagsOptions = {
      selected: fetch(
        this.options,
        "selected",
        rbBlock(() => this.value()),
      ),
      disabled: this.options["disabled"],
    };

    return this.selectContentTag(
      this.optionGroupsFromCollectionForSelect(
        this.collection,
        this.groupMethod,
        this.groupLabelMethod,
        this.optionKeyMethod,
        this.optionValueMethod,
        optionTagsOptions,
      ),
      this.options,
      this.htmlOptions,
    );
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the class above.
export interface GroupedCollectionSelect {
  /** @internal */
  selectContentTag(
    optionTags: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ): unknown;
  optionGroupsFromCollectionForSelect(
    collection: unknown,
    groupMethod: unknown,
    groupLabelMethod: unknown,
    optionKeyMethod: unknown,
    optionValueMethod: unknown,
    selectedKey?: unknown,
  ): SafeBuffer | string;
}

include(GroupedCollectionSelect, SelectRenderer);
include(GroupedCollectionSelect, FormOptionsHelper);

Tags.GroupedCollectionSelect = GroupedCollectionSelect;
