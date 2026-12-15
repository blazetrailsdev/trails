import { ActionView, Tags } from "../../namespaces.js";
import { isBlank, stringifyKeys, type SafeBuffer } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block, fetch, hashDelete } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { toI } from "@blazetrails/ruby-compat/numeric";

import type { tagBuilder } from "../tag-helper.js";

interface SelectRendererHost {
  addDefaultNameAndField(options: Record<string, unknown>): void;
  contentTag(name: string, content: unknown, options: Record<string, unknown>): unknown;
  tag(name: string, options: Record<string, unknown>): unknown;
  tagBuilder(): ReturnType<typeof tagBuilder>;
  value(): unknown;
  promptText(prompt: unknown): unknown;
  isPlaceholderRequired(htmlOptions: Record<string, unknown>): boolean;
  addOptions(optionTags: unknown, options: Record<string, unknown>, value?: unknown): unknown;
}

export const SelectRenderer = {
  /** @internal */
  selectContentTag(
    this: SelectRendererHost,
    optionTags: unknown,
    options: Record<string, unknown>,
    htmlOptions: Record<string, unknown>,
  ): unknown {
    htmlOptions = stringifyKeys(htmlOptions);
    for (const prop of ["required", "multiple", "size"]) {
      if (prop in options && !(prop in htmlOptions)) htmlOptions[prop] = hashDelete(options, prop);
    }

    this.addDefaultNameAndField(htmlOptions);

    if (this.isPlaceholderRequired(htmlOptions)) {
      if (options["includeBlank"] === false)
        throw new ArgumentError("include_blank cannot be false for a required field.");
      if (!rtest(options["prompt"]) && !rtest(options["includeBlank"]))
        options["includeBlank"] = true;
    }

    const value = fetch(
      options,
      "selected",
      block(() => this.value()),
    );
    const select = this.contentTag(
      "select",
      this.addOptions(optionTags, options, value),
      htmlOptions,
    );

    if (
      rtest(htmlOptions["multiple"]) &&
      rtest(Object.hasOwn(options, "includeHidden") ? options.includeHidden : true)
    ) {
      const tagOptions: Record<string, unknown> = {
        disabled: htmlOptions["disabled"],
        name: htmlOptions["name"],
        type: "hidden",
        value: "",
      };
      if (!ActionView.Base.removeHiddenFieldAutocomplete) tagOptions["autocomplete"] = "off";
      return (this.tag("input", tagOptions) as SafeBuffer).plus(select);
    } else {
      return select;
    }
  },

  /** @internal */
  isPlaceholderRequired(this: SelectRendererHost, htmlOptions: Record<string, unknown>): boolean {
    return (
      rtest(htmlOptions["required"]) &&
      !rtest(htmlOptions["multiple"]) &&
      toI(Object.hasOwn(htmlOptions, "size") ? htmlOptions.size : 1) === 1
    );
  },

  /** @internal */
  addOptions(
    this: SelectRendererHost,
    optionTags: unknown,
    options: Record<string, unknown>,
    value: unknown = null,
  ): unknown {
    if (rtest(options["includeBlank"])) {
      const content = typeof options["includeBlank"] === "string" ? options["includeBlank"] : null;
      const label = content == null ? " " : null;
      optionTags = this.tagBuilder()
        .option(content, { value: "", label })
        .plus("\n")
        .plus(optionTags);
    }

    if (isBlank(value) && rtest(options["prompt"])) {
      const tagOptions: Record<string, unknown> = { value: "" };
      if (options["disabled"] === "") tagOptions["disabled"] = true;
      if (options["selected"] === "") tagOptions["selected"] = true;
      optionTags = this.tagBuilder()
        .option(this.promptText(options["prompt"]), tagOptions)
        .plus("\n")
        .plus(optionTags);
    }

    return optionTags;
  },
};

Tags.SelectRenderer = SelectRenderer;
