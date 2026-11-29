import { defineConfig } from "tsup";
export default defineConfig({
  entry: {
    index: "src/server/index.ts",
    "production-preflight": "tools/production-preflight.ts",
  },
  format: ["esm"],
  target: "node22",
  outDir: "dist/server",
  sourcemap: true,
  clean: true,
});
