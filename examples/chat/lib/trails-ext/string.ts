/** @noRailsEquivalent PERMANENT */
export function isAllEmoji(s: string): boolean {
  return /^(\p{Emoji_Presentation}|\p{Extended_Pictographic}|️)+$/u.test(s);
}
