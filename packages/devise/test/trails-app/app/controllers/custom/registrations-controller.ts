import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Devise } from "@blazetrails/devise";

await rbAutoloadLoad(Devise, "RegistrationsController");
const DeviseRegistrationsController = Devise.RegistrationsController!;

const Custom = ((TopLevel as Record<string, unknown>).Custom ??= constSet(TopLevel, "Custom", {
  name: "Custom",
}));

export class RegistrationsController extends DeviseRegistrationsController {
  private _newBlockCalled?: boolean;
  private _createBlockCalled?: boolean;
  private _updateBlockCalled?: boolean;

  static {
    constSet(Custom, "RegistrationsController", this);
  }

  override async new(): Promise<void> {
    await super.new((_resource) => {
      this._newBlockCalled = true;
    });
  }

  override async create(): Promise<void> {
    await super.create((_resource) => {
      this._createBlockCalled = true;
    });
  }

  override async update(): Promise<void> {
    await super.update((_resource) => {
      this._updateBlockCalled = true;
    });
  }

  isCreateBlockCalled(): boolean {
    return this._createBlockCalled === true;
  }

  isUpdateBlockCalled(): boolean {
    return this._updateBlockCalled === true;
  }

  isNewBlockCalled(): boolean {
    return this._newBlockCalled === true;
  }
}
