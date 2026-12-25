const SOURCE = "https://github.com/blazetrailsdev/trails/blob/main/examples/devise-gallery";

export const ApplicationHelper = {
  /** Links a file of this app, given from its root, to its source. */
  linkToSource(this: { linkTo(name: string, url: string): unknown }, path: string): unknown {
    return this.linkTo(path, `${SOURCE}/${path}`);
  },
};
