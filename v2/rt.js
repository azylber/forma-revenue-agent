// Tiny runtime so the design components run as React: same templates, same logic classes.
import React from "react";
export const h = (t, p, ...c) => React.createElement(t, fix(t, p), ...c);
export const F = React.Fragment;
const BOOL = new Set(["disabled", "checked", "required", "readOnly", "hidden", "selected", "multiple", "open"]);
export function G(s, path) {
  let v = s;
  for (const k of path.split(".")) { if (v == null) return undefined; v = v[k]; }
  return v;
}
export function S(v) { return v == null ? "" : typeof v === "boolean" ? String(v) : v; }
function camel(k) { return k.startsWith("--") ? k : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); }
export function ST(str) {
  if (!str || typeof str !== "string") return undefined;
  const out = {}; let depth = 0, cur = "";
  const push = (d) => { const i = d.indexOf(":"); if (i > 0) { const k = d.slice(0, i).trim(); const v = d.slice(i + 1).trim(); if (k && v) out[camel(k)] = v; } };
  for (const ch of str) { if (ch === "(") depth++; else if (ch === ")") depth--; if (ch === ";" && depth === 0) { push(cur); cur = ""; } else cur += ch; }
  push(cur);
  return out;
}
export function X(s, name, item, i) { const o = Object.create(s); o[name] = item; o[name + "Index"] = i; return o; }
export class DCLogic extends React.Component {
  render() {
    const C = this.constructor;
    const props = Object.assign({}, C.defaults, this.props);
    const scope = Object.assign({}, props, this.state, this.renderVals ? this.renderVals() : {});
    return C.tpl(scope);
  }
}
// Normalise props produced by templates (boolean attributes given as "false" strings).
export function fix(type, props) {
  if (props) for (const k of Object.keys(props)) {
    if (BOOL.has(k) && (props[k] === "false" || props[k] === false || props[k] == null)) delete props[k];
    else if (BOOL.has(k) && props[k] === "true") props[k] = true;
    if ((type === "input" || type === "textarea") && k === "value" && props.onChange == null) { props.defaultValue = props.value; delete props.value; }
  }
  return props;
}
