// Offline build: esbuild bundles the React app, Tailwind v4 compiles CSS from scanned class candidates.
import { build } from "esbuild";
import { compile } from "tailwindcss";
import { cpSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = new URL("..", import.meta.url).pathname;
const out = join(root, "dist");
const prod = process.argv.includes("--prod");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// One id per build: the page asks the server for it now and then, and reloads itself when a newer build is out,
// so a tab left open on a phone does not keep running yesterday's screens.
const buildId = Date.now().toString(36);
await build({
  entryPoints: [join(root, "src/ui/main.tsx")],
  bundle: true,
  minify: prod,
  sourcemap: !prod,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  outfile: join(out, "app.js"),
  define: { "process.env.NODE_ENV": JSON.stringify(prod ? "production" : "development"), "process.env.META_GRAPH_VERSION": "undefined", "process.env.FORMA_SUPPORT_EMAIL": JSON.stringify(process.env.FORMA_SUPPORT_EMAIL ?? ""), "process.env.BUILD_ID": JSON.stringify(buildId) },
  logLevel: "warning",
});

await build({
  entryPoints: [join(root, "src/widget/chat.ts")],
  bundle: true,
  minify: prod,
  format: "iife",
  target: "es2019",
  outfile: join(out, "chat-widget.js"),
  logLevel: "warning",
});

await build({
  entryPoints: [join(root, "src/menu-page/main.ts")],
  bundle: true,
  minify: prod,
  format: "iife",
  target: "es2019",
  outfile: join(out, "cardapio.js"),
  logLevel: "warning",
});

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|html)$/.test(f) ? [p] : [];
  });
}
const candidates = new Set();
for (const f of [...walk(join(root, "src")), join(root, "public/index.html")]) {
  for (const m of readFileSync(f, "utf8").matchAll(/[A-Za-z0-9_\-:/.\[\]#%()!@,]+/g)) candidates.add(m[0]);
}
const twDir = dirname(require.resolve("tailwindcss/package.json"));
const compiler = await compile(readFileSync(join(root, "src/ui/styles.css"), "utf8"), {
  base: root,
  loadStylesheet: async (id, base) => {
    const path = id === "tailwindcss" ? join(twDir, "index.css") : join(base, id);
    return { content: readFileSync(path, "utf8"), base: dirname(path), path };
  },
});
writeFileSync(join(out, "app.css"), compiler.build([...candidates]));
writeFileSync(join(out, "index.html"), readFileSync(join(root, "public/index.html"), "utf8").replace('href="app.css"', `href="app.css?v=${buildId}"`).replace('src="app.js"', `src="app.js?v=${buildId}"`));
writeFileSync(join(out, "version.txt"), buildId);
for (const f of readdirSync(join(root, "public"))) if (f !== "index.html") cpSync(join(root, "public", f), join(out, f), { recursive: true });
console.log(`built ${prod ? "production" : "dev"} bundle in dist/`);
