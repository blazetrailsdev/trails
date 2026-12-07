import { API } from "typescript/sync";

let api: API | undefined;

export function tsApi(): API {
  return (api ??= new API());
}
