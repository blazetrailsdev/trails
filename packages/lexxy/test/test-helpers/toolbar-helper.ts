import type { Page } from "playwright";

export async function applyHighlightOption(
  page: Page,
  attribute: string,
  buttonIndex: number,
): Promise<void> {
  await page.locator("[name='highlight']").click();

  await page
    .locator("lexxy-highlight-dropdown [data-dropdown-panel] .lexxy-highlight-colors")
    .locator(`.lexxy-highlight-button[data-style='${attribute}']`)
    .nth(buttonIndex - 1)
    .click();
}
