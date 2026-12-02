declare module "notice-origin" {
  export interface Origin {
    host: string;
  }
  export function origin(): Origin;
}
