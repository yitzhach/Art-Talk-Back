// The page reader on its own (D-188): what the Show Tracker's Worker uses to
// open one link an artist pasted, with the same rules as the assistant's
// read_web_page (public sites only, never an application site whose terms
// forbid it, one page, size and time capped). Bundled into
// art-show-tracker/page-reader.js by `pnpm --filter @studio/sdk
// bundle:page-reader`, so the rules live in one place.
export { BLOCKED_SITES, checkUrl, readPage } from "./web";
