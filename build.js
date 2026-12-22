import { build } from "esbuild";
import { cp } from "node:fs/promises";
await cp("public", "site", { recursive: true });
await build({
  entryPoints: ["src/main.jsx"],
  bundle: true,
  outdir: "site",
  minify: true,
  loader: { ".woff2": "file", ".png": "file" },
  define: { __HOSTED__: "true" },
});
