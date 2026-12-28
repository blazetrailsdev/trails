import "./constants.ember-constraint.generated.js";

export interface ConstraintRequest {
  fullpath: string;
  format(): { isHtml(): boolean } | null;
}

export class EmberConstraint {
  matches(request: ConstraintRequest): boolean {
    return (
      this.isHtmlRequest(request) &&
      !this.isTrailsInfoRequest(request) &&
      !this.isTrailsActiveStorageRequest(request)
    );
  }

  /** @internal */
  private isTrailsInfoRequest(request: ConstraintRequest): boolean {
    return ["/trails/info", "/trails/mailers"].some((prefix) =>
      request.fullpath.startsWith(prefix),
    );
  }

  /** @internal */
  private isTrailsActiveStorageRequest(request: ConstraintRequest): boolean {
    return request.fullpath.startsWith("/trails/active_storage");
  }

  /** @internal */
  private isHtmlRequest(request: ConstraintRequest): boolean {
    return request.format()!.isHtml();
  }
}
