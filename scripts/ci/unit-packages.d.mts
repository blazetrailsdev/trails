export declare function reverseEdges(packagesDir?: string): Map<string, Set<string>>;
export declare function unitPackages(yml?: string): string[];
export declare function affectedPackages(
  files: string[],
  dependents?: Map<string, Set<string>>,
): string[];
