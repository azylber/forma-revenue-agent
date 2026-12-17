// The screens (src/ui) cannot be fully type-checked here because React's type package is not installed.
// This still runs the compiler over them and fails on the errors that do not depend on React types:
// names that do not exist, duplicate declarations and syntax errors.
import { spawnSync } from "node:child_process";
const r = spawnSync("npx", ["tsc", "-p", "tsconfig.ui.json"], { encoding: "utf8" });
const hard = /error TS(1\d{3}|2300|2304|2305|2307(?!.*react)|2451|2552|2440|2448|2454|2393)\b/;
const bad = `${r.stdout}${r.stderr}`.split("\n").filter((l) => hard.test(l) && !/Cannot find module 'react/.test(l));
if (bad.length) { console.error(bad.join("\n")); console.error(`\n${bad.length} error(s) in the screens.`); process.exit(1); }
console.log("screens: no undefined names, duplicate declarations or syntax errors");
