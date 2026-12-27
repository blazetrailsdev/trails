import "./constants.trailing-slash-constraint.generated.js";

export class TrailingSlashConstraint {
  matches(request: { originalFullpath: string }): boolean {
    return !request.originalFullpath.split("?")[0].endsWith("/");
  }
}
