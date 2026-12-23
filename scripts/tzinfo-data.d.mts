export function buildTzinfoData(options?: {
  packages?: string;
  stamps?: string;
  run?: (step: string[]) => Promise<number>;
}): Promise<number>;
