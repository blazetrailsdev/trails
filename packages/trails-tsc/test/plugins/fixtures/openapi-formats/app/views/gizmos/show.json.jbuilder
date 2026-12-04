json.id(this.gizmo.id);
json.details(() => {
  json.extractBang(this.gizmo, "name");
});
await json.partialBang("gizmos/owner", { gizmo: this.gizmo });
json.gizmo(this.gizmo);
