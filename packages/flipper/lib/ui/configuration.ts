import { InvalidConfigurationValue } from "../errors.js";
import { Option } from "./configuration/option.js";

/** @noRailsEquivalent PERMANENT */
export type Source = (
  keys: readonly string[],
) => Record<string, string> | Promise<Record<string, string>>;

export class Configuration {
  static readonly VALID_BANNER_CLASS_VALUES: readonly string[] = Object.freeze([
    "danger",
    "dark",
    "info",
    "light",
    "primary",
    "secondary",
    "success",
    "warning",
  ]);

  static readonly DEFAULT_DESCRIPTIONS_SOURCE: Source = (_keys) => ({});
  static readonly DEFAULT_ACTOR_NAMES_SOURCE: Source = (_keys) => ({});
  static readonly DEFAULT_DISABLE_FULLY_ENABLE_MESSAGE =
    "Fully enabling features via the UI is disabled.";

  readonly delete: Option;
  bannerText: string | null;
  readOnly: boolean;
  applicationHref: string | null = null;
  navItems: { title: string; href: string }[];
  featureCreationEnabled: boolean;
  featureRemovalEnabled: boolean;
  fun: boolean;
  cloudRecommendation: boolean;
  versionCheckEnabled: boolean;
  addActorPlaceholder: string;
  descriptionsSource: Source;
  actorNamesSource: Source;
  showFeatureDescriptionInList: boolean;
  actorsSeparator: string;
  confirmFullyEnable: boolean;
  confirmDisable: boolean;
  disableFullyEnable: boolean | string | null;

  /** @internal */
  private _bannerClass: string;

  constructor() {
    this.delete = new Option(
      "Danger Zone",
      "Deleting a feature removes it from the list of features and disables it for everyone.",
    );
    this.bannerText = null;
    this._bannerClass = "danger";
    this.featureCreationEnabled = true;
    this.featureRemovalEnabled = true;
    this.fun = true;
    this.cloudRecommendation = true;
    this.versionCheckEnabled = false;
    this.addActorPlaceholder = "a flipper id";
    this.descriptionsSource = Configuration.DEFAULT_DESCRIPTIONS_SOURCE;
    this.actorNamesSource = Configuration.DEFAULT_ACTOR_NAMES_SOURCE;
    this.showFeatureDescriptionInList = false;
    this.actorsSeparator = ",";
    this.confirmFullyEnable = false;
    this.confirmDisable = true;
    this.disableFullyEnable = null;
    this.readOnly = false;
    this.navItems = [
      { title: "Features", href: "features" },
      { title: "Settings", href: "settings" },
    ];
  }

  get bannerClass(): string {
    return this._bannerClass;
  }

  set bannerClass(value: string) {
    this._bannerClass = (this.constructor as typeof Configuration).validateBannerClass(value);
  }

  get applicationBreadcrumbHref(): string | null {
    return this.applicationHref;
  }

  set applicationBreadcrumbHref(applicationHref: string | null) {
    this.applicationHref = applicationHref;
  }

  isUsingDescriptions(): boolean {
    return this.descriptionsSource !== Configuration.DEFAULT_DESCRIPTIONS_SOURCE;
  }

  isShowFeatureDescriptionInList(): boolean {
    return this.isUsingDescriptions() && this.showFeatureDescriptionInList;
  }

  disableFullyEnableMessage(): string {
    if (typeof this.disableFullyEnable === "string") {
      return this.disableFullyEnable;
    } else {
      return Configuration.DEFAULT_DISABLE_FULLY_ENABLE_MESSAGE;
    }
  }

  static validateBannerClass(value: string): string {
    if (!this.VALID_BANNER_CLASS_VALUES.includes(value)) {
      throw new InvalidConfigurationValue(
        `The banner_class provided '${value}' is ` +
          `not one of: ${this.VALID_BANNER_CLASS_VALUES.join(", ")}`,
      );
    }
    return value;
  }
}
