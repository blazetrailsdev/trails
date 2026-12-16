import { ActionText } from "./action-text.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

type SystemTestHost = {
  page(): Promise<{
    locator(selector: string): {
      evaluate<A>(fn: (element: unknown, arg: A) => void, arg: A): Promise<void>;
    };
  }>;
};

async function fillInRichTextarea(
  this: SystemTestHost,
  locator: string | null | { with?: unknown; id?: string } = null,
  options: { with?: unknown; id?: string } = {},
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
    const string = locator.includes("'")
      ? `concat('${locator.split("'").join(`', "'", '`)}')`
      : `'${locator}'`;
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
  if (options.id !== undefined) selector += `[(./@id = '${options.id}')]`;
  const page = await this.page();
  await page.locator(`xpath=${selector}`).evaluate((element, html) => {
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
