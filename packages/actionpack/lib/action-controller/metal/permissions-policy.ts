import { ActionController } from "../../namespaces.js";
import { Concern, extend } from "@blazetrails/activesupport";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { CallbackOptions, beforeAction } from "../../abstract-controller/callbacks.js";
import type { PermissionsPolicy as Policy } from "../../action-dispatch/http/permissions-policy.js";
import type { Request } from "../../action-dispatch/http/request.js";

/** @internal */
export interface PermissionsPolicyClassHost {
  beforeAction: OmitThisParameter<typeof beforeAction>;
}

export const ClassMethods = {
  permissionsPolicy(
    this: PermissionsPolicyClassHost,
    options: CallbackOptions = {},
    block?: (this: any, policy: Policy) => void,
  ): void {
    this.beforeAction((controller) => {
      const request = (controller as unknown as { request: Request }).request;
      if (!rbObjRespondTo(request, "permissionsPolicy")) {
        throw new RuntimeError(
          "Cannot override permissions_policy if no global permissions_policy configured.",
        );
      }
      if (block) {
        const policy = rbObjClone(request.permissionsPolicy!);
        block.call(controller, policy);
        request.permissionsPolicy = policy;
      }
    }, options);
  },
};

export const PermissionsPolicy = { ClassMethods };
extend(PermissionsPolicy, Concern);

ActionController.PermissionsPolicy = PermissionsPolicy;
