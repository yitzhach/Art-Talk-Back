// Builds the page reader (workers/assistant/src/page-reader.ts) as one module
// for the Show Tracker's Worker, which has no build step (D-188). Vendored there:
//   pnpm --filter @studio/sdk bundle:page-reader --out <art-show-tracker>/page-reader.js
//   ... --check --out <file>   fails if <file> is not what this source builds to.
import { bundle } from "./bundle.mjs";

await bundle({
  name: "bundle:page-reader",
  entry: "../../../workers/assistant/src/page-reader.ts",
  defaultOut: "dist/page-reader.js",
  options: { format: "esm", target: "es2022" },
  banner: "// Generated from yitzhach/Art-Talk-Back workers/assistant/src/page-reader.ts (bundle:page-reader): do not edit.",
});
