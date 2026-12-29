export function names(list: readonly { name: string }[] | null): string[] {
  return (list ?? []).map(({ name }) => name);
}
