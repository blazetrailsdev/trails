import { ActionText } from "./action-text.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";

type SystemTestHost = {
  page(): Promise<{
    locator(
      selector: string,
      options?: { hasText: RegExp },
    ): {
      evaluate(fn: (element: unknown, html: string) => void, html: string): Promise<void>;
    };
  }>;
};

type FillInOptions = { with?: unknown; id?: string; class?: string; text?: string };

/** @noRailsEquivalent PERMANENT */
function stringLiteral(value: string): string {
  return value.includes("'") ? `concat('${value.split("'").join(`', "'", '`)}')` : `'${value}'`;
}

async function fillInRichTextarea(
  this: SystemTestHost,
  locator: string | null | FillInOptions = null,
  options: FillInOptions = {},
): Promise<void> {
  if (locator !== null && typeof locator === "object") {
    options = locator;
    locator = null;
  }
  if (!Object.hasOwn(options, "with")) throw new ArgumentError("missing keyword: :with");
  const xpath =
    ".//*[((./@role = 'textbox') and ((./@contenteditable = '') or (./@contenteditable = 'true')))]";
  let selector: string;
  if (locator == null) {
    selector = xpath;
  } else {
    const string = stringLiteral(locator);
    const inputLocatedByName = `//input[(./@name = ${string})]/@id`;
    const inputLocatedByLabel = `//label[contains(normalize-space(string(.)), ${string})]/@for`;

    selector =
      xpath +
      "[(((((" +
      `./@id = ${string}) or ` +
      `(./@placeholder = ${string})) or ` +
      `(./@aria-label = ${string})) or ` +
      `(./@input = ${inputLocatedByName})) or ` +
      `(./@id = ${inputLocatedByLabel}))]`;
  }
  const { with: _with, id, class: klass, text, ...invalid } = options;
  if (Object.keys(invalid).length > 0) {
    throw new ArgumentError(
      `Invalid option(s) ${Object.keys(invalid)
        .map((k) => `:${k}`)
        .join(", ")}, should be one of :id, :class, :text`,
    );
  }
  if (id !== undefined) selector += `[(./@id = ${stringLiteral(id)})]`;
  if (klass !== undefined) {
    selector += `[contains(concat(' ', normalize-space(./@class), ' '), ${stringLiteral(` ${klass} `)})]`;
  }
  const page = await this.page();
  await page
    .locator(
      `xpath=${selector}`,
      text !== undefined ? { hasText: new RegExp(regexpEscape(text)) } : undefined,
    )
    .evaluate((element, html) => {
      const self = element as { value?: string; editor: { loadHTML(html: string): void } };
      if ("value" in self) {
        self.value = html;
      } else {
        self.editor.loadHTML(html);
      }
    }, rbObjAsString(options.with));
}

export const SystemTestHelper = {
  fillInRichTextarea,
  fillInRichTextArea: fillInRichTextarea,
};

ActionText.SystemTestHelper = SystemTestHelper;
