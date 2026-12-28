/** @noRailsEquivalent PERMANENT */
export interface RequestedAttribute {
  name: string;
  nameFormat?: string | null;
  friendlyName?: string | null;
  isRequired?: boolean | null;
  attributeValue?: unknown;
}

/** @noRailsEquivalent PERMANENT */
export class AttributeService {
  readonly attributes: RequestedAttribute[] = [];
  name: string | null = null;
  index = "1";

  isConfigured(): boolean {
    return this.attributes.length > 0 && this.name != null;
  }

  serviceName(name: string | null): void {
    this.name = name;
  }

  serviceIndex(index: string): void {
    this.index = index;
  }

  addAttribute(options: RequestedAttribute): void {
    this.attributes.push(options);
  }
}
