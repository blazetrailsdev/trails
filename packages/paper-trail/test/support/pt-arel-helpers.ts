export function arelValue(node: unknown): unknown {
  return (node as { value: unknown }).value;
}
