/** @noRailsEquivalent PERMANENT — docs/porting/out-of-scope.md, "Core extensions are not installed on native prototypes" */
export function isAllEmoji(s: string): boolean {
  return /^(\p{Emoji_Presentation}|\p{Extended_Pictographic}|️)+$/u.test(s);
}
