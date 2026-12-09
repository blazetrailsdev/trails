import { TopLevel } from "@blazetrails/ruby-compat/object";

type Normalizer = { normalizePath(path: string): string };
type ActionDispatchNamespace = { Journey?: { Router?: { Utils?: Normalizer } } };

export const FallbackPathNormalizer = {
  normalizePath(path: string): string {
    return path;
  },
};

const Utils = (TopLevel as { ActionDispatch?: ActionDispatchNamespace }).ActionDispatch?.Journey
  ?.Router?.Utils;

export const PathNormalizer: Normalizer = Utils != null ? Utils : FallbackPathNormalizer;
