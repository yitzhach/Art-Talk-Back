// Gate item 5: for every route, a user of studio A acting on studio B's
// records gets 404 (D-016) and B's data is unchanged. The last test fails if
// a route exists that this file doesn't cover.
import { env } from "cloudflare:test";
import { SYNC_PUSH_MAX_OPS, newId } from "@studio/core";
import { beforeAll, describe, expect, it } from "vitest";
import { makeWork, studioSlug } from "./catalogue-helpers";
import { ASSISTANT, BASE, call, makeStudio, type Studio } from "./helpers";
import { vi } from "vitest";

let A: Studio;
let B: Studio;
const b: Record<string, any> = {};

/** Everything studio B owns, to prove nothing changed. */
async function snapshotB() {
  const out: Record<string, unknown> = {};
  for (const t of ["artworks", "clients", "shows", "sales", "placements", "files", "studio_settings", "activity_log", "memberships",
    "assistant_policy", "pending_actions", "assistant_messages", "boards", "pins", "board_feedback", "shares",
    "visitors", "visitor_messages", "visitor_pages", "leads", "assistant_usage", "orders", "payment_events",
    "collector_links", "followers", "commissions", "site_counts", "error_counts", "error_alerts"]) {
    out[t] = (await env.DB.prepare(`SELECT * FROM ${t} WHERE studio_id = ? ORDER BY 1`).bind(B.studioId).all()).results;
  }
  return out;
}

beforeAll(async () => {
  A = await makeStudio("A");
  B = await makeStudio("B");
  b.artwork = (await call("/v1/artworks", { method: "POST", cookie: B.cookie, json: { title: "B's heron", collection: "B's collection" } })).data;
  b.client = (await call("/v1/clients", { method: "POST", cookie: B.cookie, json: { name: "B's client" } })).data;
  b.show = (await call("/v1/shows", { method: "POST", cookie: B.cookie, json: { name: "B's show" } })).data;
  b.sale = (await call("/v1/sales", { method: "POST", cookie: B.cookie, json: { showId: b.show.id, title: "B's sale" } })).data;
  b.placement = (await call("/v1/placements", { method: "POST", cookie: B.cookie,
    json: { name: "B's booth", format: "booth-studio/1", scene: { art: [] } } })).data;
  const pup = (await call("/v1/files/upload-url", { method: "POST", cookie: B.cookie, json: { name: "p.jpg", contentType: "image/jpeg", size: 3 } })).data;
  await call(pup.uploadUrl.replace(BASE, ""), { method: "PUT", body: "abc", headers: { "Content-Length": "3" } });
  b.placementFile = (await call(`/v1/files/${pup.file.id}/attach`, { method: "POST", cookie: B.cookie, json: { entityType: "placement", entityId: b.placement.id } })).data;
  const up = (await call("/v1/files/upload-url", { method: "POST", cookie: B.cookie, json: { name: "b.jpg", contentType: "image/jpeg", size: 3 } })).data;
  await call(up.uploadUrl.replace(BASE, ""), { method: "PUT", body: "abc", headers: { "Content-Length": "3" } });
  b.file = (await call(`/v1/files/${up.file.id}/attach`, { method: "POST", cookie: B.cookie, json: { entityType: "artwork", entityId: b.artwork.id } })).data;
  b.board = (await call("/v1/boards", { method: "POST", cookie: B.cookie, json: { name: "B's board" } })).data;
  const wup = (await call("/v1/files/upload-url", { method: "POST", cookie: B.cookie, json: { name: "w.jpg", contentType: "image/jpeg", size: 3 } })).data;
  await call(wup.uploadUrl.replace(BASE, ""), { method: "PUT", body: "abc", headers: { "Content-Length": "3" } });
  b.pin = (await call("/v1/pins", { method: "POST", cookie: B.cookie, json: { boardId: b.board.id, kind: "image", fileId: wup.file.id, title: "B's card" } })).data;
  b.pinFile = (await call(`/v1/files/${wup.file.id}/attach`, { method: "POST", cookie: B.cookie, json: { entityType: "pin", entityId: b.pin.id } })).data;
  b.feedback = (await call("/v1/feedback", { method: "POST", cookie: B.cookie, json: { boardId: b.board.id, pinId: b.pin.id, text: "B's note" } })).data;
  b.deletedPin = (await call("/v1/pins", { method: "POST", cookie: B.cookie, json: { boardId: b.board.id, kind: "idea", note: "gone" } })).data;
  await call(`/v1/pins/${b.deletedPin.id}`, { method: "DELETE", cookie: B.cookie, headers: { "If-Match": "1" } });
  b.share = (await call("/v1/shares", { method: "POST", cookie: B.cookie, json: { boardId: b.board.id, permission: "contribute" } })).data;
  b.logId = (await call("/v1/activity", { cookie: B.cookie })).data.items[0].id;
  b.card = (await call("/v1/assistant/act", { method: "POST", cookie: B.cookie, headers: ASSISTANT,
    json: { action: "sale.create", input: { title: "B's card", showId: b.show.id }, summary: "B" } })).data.proposal;
  await call("/v1/assistant/policy/show.create", { method: "PUT", cookie: B.cookie, json: { level: "confirm" } });
  const thread = (await call("/v1/assistant/thread", { cookie: B.cookie })).data.threadId;
  await call("/v1/assistant/thread/messages", { method: "POST", cookie: B.cookie, headers: ASSISTANT,
    json: { threadId: thread, app: null, messages: [{ role: "user", content: "B's words" }] } });
  b.thread = thread;
  // B's public work, with a picture: A's studio slug must never return it.
  b.public = await makeWork(B, { title: "B's public heron", collection: "B's birds", tags: ["b-tag"] }, { publish: true });
  await env.DB.prepare("INSERT INTO site_counts (studio_id, day, kind, artwork_id, n) VALUES (?, ?, 'view', ?, 7)")
    .bind(B.studioId, new Date().toISOString().slice(0, 10), b.public.work.id).run();
  // B's site (Site 3.0 stage 2): a public site photo in a place, and a profile.
  b.banner = await makeWork(B, { title: "B's banner", kind: "site_photo" }, { publish: true });
  const bs = (await call("/v1/settings", { cookie: B.cookie })).data;
  await call("/v1/settings", { method: "PATCH", cookie: B.cookie, headers: { "If-Match": String(bs.version) },
    json: { meta: { ...bs.meta, site: { name: "B's site", phone: "5551234567", photos: { "home.hero": [b.banner.work.id, b.public.work.id] },
      checkout: { enabled: true, venmo: "@B-Artist", shippingCents: 1000 } } } } });
  // B's published show page (D-182): its photo and its work.
  await call("/v1/actions/show.add_artwork", { method: "POST", cookie: B.cookie, json: { showId: b.show.id, artworkId: b.public.work.id } });
  const bShowPage = await call("/v1/actions/show.set_page", { method: "POST", cookie: B.cookie,
    json: { showId: b.show.id, version: b.show.version, published: true, photos: [b.banner.work.id] } });
  if (bShowPage.status !== 200) throw new Error(`show page ${bShowPage.status} ${bShowPage.raw}`);
  b.show = bShowPage.data.result;
  // B's buyable piece (Site 3.0 stage 4).
  b.forSale = await makeWork(B, { title: "B's small heron", priceCents: 20_000, width: 10, height: 10, shipping: { tier: 1 } }, { publish: true });
  b.opKey = newId();
  await call("/v1/artworks", { method: "POST", cookie: B.cookie, headers: { "Idempotency-Key": b.opKey }, json: { title: "B keyed" } });
  // B's site visitor (Site 3.0 stage 3): a chat, a made page, a hold request.
  let lastMail = "";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_u: any, init?: RequestInit) => {
    try { lastMail = String(JSON.parse(String(init?.body)).text ?? ""); } catch { /* not a mail */ }
    return Response.json({ id: "email" });
  });
  const bSlug = await studioSlug(B.studioId);
  const bv = { "x-visitor-key": BVISITOR };
  const start = (await call(`/v1/public/studios/${bSlug}/visitor/turn-start`, { method: "POST", headers: { ...ASSISTANT, ...bv }, json: {} })).data;
  b.visitorThread = start.threadId;
  await call(`/v1/public/studios/${bSlug}/visitor/turn`, { method: "POST", headers: { ...ASSISTANT, ...bv }, json: {
    threadId: start.threadId, user: "B's visitor question", reply: "B's answer", works: [b.public.work.slug], askArtist: false, fixed: 0,
    model: "claude-haiku-5-5", usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 } } });
  b.page = (await call(`/v1/public/studios/${bSlug}/visitor/pages`, { method: "POST", headers: bv, json: { title: "B's page", works: [b.public.work.slug] } })).data;
  b.lead = (await call(`/v1/public/studios/${bSlug}/visitor/leads`, { method: "POST", headers: bv,
    json: { kind: "hold", works: [b.public.work.slug], email: "b-visitor@example.test", name: "B's visitor", threadId: start.threadId } })).data;
  b.order = (await call(`/v1/public/studios/${bSlug}/visitor/orders`, { method: "POST", headers: bv,
    json: { work: b.forSale.work.slug, method: "venmo", name: "B's buyer", email: "b-buyer@example.test", address: { line1: "1 B St", city: "B", state: "NY", postalCode: "10001" } } })).data;
  // B's collectors (Site 3.0 stage 6): a collector with a link and a commission, a follower, a work in first look.
  b.collector = (await call("/v1/clients", { method: "POST", cookie: B.cookie, json: { name: "B's collector", email: "b-collector@example.test" } })).data;
  b.link = (await call(`/v1/collectors/${b.collector.id}/link`, { method: "POST", cookie: B.cookie })).data.link;
  b.linkToken = b.link.path.split("/").pop();
  b.commission = (await call("/v1/commissions", { method: "POST", cookie: B.cookie, json: { clientId: b.collector.id, title: "B's commission" } })).data;
  b.firstLook = await makeWork(B, { title: "B's first look" }, { publish: true });
  await call(`/v1/artworks/${b.firstLook.work.id}/first-look`, { method: "POST", cookie: B.cookie, json: {} });
  await call(`/v1/public/studios/${bSlug}/follow/email-code`, { method: "POST", headers: bv, json: { email: "b-fan@example.test" } });
  b.followCode = /\b(\d{6})\b/.exec(lastMail)![1];
  b.followerPath = (await call(`/v1/public/studios/${bSlug}/follow/verify`, { method: "POST", headers: bv, json: { email: "b-fan@example.test", code: b.followCode } })).data.path;
  b.followerToken = b.followerPath.split("/").pop();
  if (!b.commission?.id || !b.linkToken || !b.followerToken) throw new Error(`B collectors: ${JSON.stringify([b.commission, b.link, b.followerPath])}`);
  if (!b.order?.id) throw new Error(`B order: ${JSON.stringify(b.order)}`);
  if (!b.lead?.id) throw new Error(`B lead: ${JSON.stringify(b.lead)} page: ${JSON.stringify(b.page)}`);
  vi.restoreAllMocks();
});
const BVISITOR = "b".repeat(32);

const covered = new Set<string>();
const cases: [string, string, () => Promise<{ status: number; data: any }>][] = [];
const attempt = (method: string, path: string, fn: () => Promise<{ status: number; data: any }>) => {
  covered.add(`${method} ${path}`);
  cases.push([method, path, fn]);
};

attempt("get", "/leads/{id}", () => call(`/v1/leads/${b.lead.id}`, { cookie: A.cookie }));
attempt("post", "/leads/{id}/approve-hold", () => call(`/v1/leads/${b.lead.id}/approve-hold`, { method: "POST", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("post", "/leads/{id}/decline", () => call(`/v1/leads/${b.lead.id}/decline`, { method: "POST", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("post", "/leads/{id}/close", () => call(`/v1/leads/${b.lead.id}/close`, { method: "POST", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("get", "/orders/{id}", () => call(`/v1/orders/${b.order.id}`, { cookie: A.cookie }));
for (const what of ["mark-paid", "ship", "cancel", "extend"]) {
  attempt("post", `/orders/{id}/${what}`, () => call(`/v1/orders/${b.order.id}/${what}`, { method: "POST", cookie: A.cookie, headers: { "If-Match": "1" },
    json: what === "ship" ? { carrier: "X", tracking: "1" } : {} }));
}
attempt("get", "/artworks/{id}", () => call(`/v1/artworks/${b.artwork.id}`, { cookie: A.cookie }));
attempt("patch", "/artworks/{id}", () => call(`/v1/artworks/${b.artwork.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { title: "pwned" } }));
attempt("delete", "/artworks/{id}", () => call(`/v1/artworks/${b.artwork.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("get", "/clients/{id}", () => call(`/v1/clients/${b.client.id}`, { cookie: A.cookie }));
attempt("patch", "/clients/{id}", () => call(`/v1/clients/${b.client.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { name: "pwned" } }));
attempt("delete", "/clients/{id}", () => call(`/v1/clients/${b.client.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("get", "/shows/{id}", () => call(`/v1/shows/${b.show.id}`, { cookie: A.cookie }));
attempt("patch", "/shows/{id}", () => call(`/v1/shows/${b.show.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { name: "pwned" } }));
attempt("delete", "/shows/{id}", () => call(`/v1/shows/${b.show.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("get", "/sales/{id}", () => call(`/v1/sales/${b.sale.id}`, { cookie: A.cookie }));
attempt("patch", "/sales/{id}", () => call(`/v1/sales/${b.sale.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { priceCents: 1 } }));
attempt("delete", "/sales/{id}", () => call(`/v1/sales/${b.sale.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("get", "/placements/{id}", () => call(`/v1/placements/${b.placement.id}`, { cookie: A.cookie }));
attempt("patch", "/placements/{id}", () => call(`/v1/placements/${b.placement.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { name: "pwned" } }));
attempt("delete", "/placements/{id}", () => call(`/v1/placements/${b.placement.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
cases.push(["post", "/actions/placement.restore", () => call("/v1/actions/placement.restore", { method: "POST", cookie: A.cookie, json: { id: b.placement.id } })]);
attempt("get", "/placements/{id}/summary", () => call(`/v1/placements/${b.placement.id}/summary`, { cookie: A.cookie }));
cases.push(["post", "/actions/placement.edit", () => call("/v1/actions/placement.edit", { method: "POST", cookie: A.cookie,
  json: { id: b.placement.id, version: 1, ops: [{ op: "rename", name: "pwned" }] } })]);
cases.push(["get", "/files/{id}/download-url (B's placement image)", () => call(`/v1/files/${b.placementFile.id}/download-url`, { cookie: A.cookie })]);
// Named actions with B's ids (these all go through POST /actions/{name}).
cases.push(["post", "/actions/show.add_artwork", () => call("/v1/actions/show.add_artwork", { method: "POST", cookie: A.cookie, json: { showId: b.show.id, artworkId: b.artwork.id } })]);
cases.push(["post", "/actions/sale.restore", () => call("/v1/actions/sale.restore", { method: "POST", cookie: A.cookie, json: { id: b.sale.id } })]);
cases.push(["post", "/actions/artwork.mark_sold", () => call("/v1/actions/artwork.mark_sold", { method: "POST", cookie: A.cookie, json: { artworkId: b.artwork.id, priceCents: 1 } })]);
// Studio Wall (D-082…D-085): B's boards, cards and comments, and A's records pointing at them.
const aBoard = async () => (await call("/v1/boards", { method: "POST", cookie: A.cookie, json: { name: "A's board" } })).data;
const act = (name: string, json: unknown) => call(`/v1/actions/${name}`, { method: "POST", cookie: A.cookie, json });
attempt("get", "/boards/{id}", () => call(`/v1/boards/${b.board.id}`, { cookie: A.cookie }));
attempt("patch", "/boards/{id}", () => call(`/v1/boards/${b.board.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { name: "pwned" } }));
attempt("delete", "/boards/{id}", () => call(`/v1/boards/${b.board.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("get", "/pins/{id}", () => call(`/v1/pins/${b.pin.id}`, { cookie: A.cookie }));
attempt("patch", "/pins/{id}", () => call(`/v1/pins/${b.pin.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { title: "pwned" } }));
attempt("delete", "/pins/{id}", () => call(`/v1/pins/${b.pin.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("get", "/feedback/{id}", () => call(`/v1/feedback/${b.feedback.id}`, { cookie: A.cookie }));
attempt("patch", "/feedback/{id}", () => call(`/v1/feedback/${b.feedback.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { text: "pwned" } }));
attempt("delete", "/feedback/{id}", () => call(`/v1/feedback/${b.feedback.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
cases.push(["post", "/actions/pin.restore", () => act("pin.restore", { id: b.deletedPin.id })]);
cases.push(["post", "/actions/board.restore", () => act("board.restore", { id: b.board.id })]);
cases.push(["post", "/actions/feedback.restore", () => act("feedback.restore", { id: b.feedback.id })]);
cases.push(["post", "/actions/pin.save (on B's board)", () => act("pin.save", { pins: [{ boardId: b.board.id, kind: "idea", note: "x" }] })]);
cases.push(["post", "/actions/pin.save (A's board, B's file)", async () => act("pin.save", { pins: [{ boardId: (await aBoard()).id, kind: "image", fileId: b.pinFile.id }] })]);
cases.push(["post", "/actions/pin.move (B's card to A's board)", async () => act("pin.move", { ids: [b.pin.id], boardId: (await aBoard()).id })]);
cases.push(["post", "/actions/pin.copy (B's card to A's board)", async () => act("pin.copy", { ids: [b.pin.id], boardId: (await aBoard()).id })]);
cases.push(["post", "/actions/pin.link", () => act("pin.link", { id: b.pin.id, version: 1, linkedType: "artwork", linkedId: b.artwork.id })]);
cases.push(["post", "/actions/pin.link (A's card, B's artwork)", async () => {
  const pin = (await call("/v1/pins", { method: "POST", cookie: A.cookie, json: { boardId: (await aBoard()).id, kind: "idea", note: "a" } })).data;
  return act("pin.link", { id: pin.id, version: 1, linkedType: "artwork", linkedId: b.artwork.id });
}]);
cases.push(["post", "/actions/feedback.star", () => act("feedback.star", { pinId: b.pin.id, starred: true })]);
cases.push(["post", "/pins (on B's board)", () => call("/v1/pins", { method: "POST", cookie: A.cookie, json: { boardId: b.board.id, kind: "idea", note: "x" } })]);
cases.push(["post", "/feedback (on B's board)", () => call("/v1/feedback", { method: "POST", cookie: A.cookie, json: { boardId: b.board.id, text: "x" } })]);
cases.push(["post", "/feedback (A's board, B's card)", async () => call("/v1/feedback", { method: "POST", cookie: A.cookie, json: { boardId: (await aBoard()).id, pinId: b.pin.id, text: "x" } })]);
cases.push(["patch", "/boards/{id} (A's board, B's card as cover)", async () => {
  const board = await aBoard();
  return call(`/v1/boards/${board.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { coverPinId: b.pin.id } });
}]);
cases.push(["get", "/files/{id}/download-url (B's card image)", () => call(`/v1/files/${b.pinFile.id}/download-url`, { cookie: A.cookie })]);
attempt("delete", "/shares/{id}", () => call(`/v1/shares/${b.share.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("post", "/activity/{id}/undo", () => call(`/v1/activity/${b.logId}/undo`, { method: "POST", cookie: A.cookie }));
attempt("post", "/files/{id}/attach", () => call(`/v1/files/${b.file.id}/attach`, { method: "POST", cookie: A.cookie, json: { entityType: "artwork", entityId: b.artwork.id } }));
attempt("get", "/files/{id}/download-url", () => call(`/v1/files/${b.file.id}/download-url`, { cookie: A.cookie }));
attempt("post", "/actions/{name}", () => call("/v1/actions/artwork.update", { method: "POST", cookie: A.cookie, json: { id: b.artwork.id, version: 1, patch: { title: "pwned" } } }));
attempt("post", "/assistant/proposals/{id}/confirm", () => call(`/v1/assistant/proposals/${b.card.id}/confirm`, { method: "POST", cookie: A.cookie }));
attempt("post", "/assistant/proposals/{id}/cancel", () => call(`/v1/assistant/proposals/${b.card.id}/cancel`, { method: "POST", cookie: A.cookie }));
attempt("post", "/assistant/act", () => call("/v1/assistant/act", { method: "POST", cookie: A.cookie, headers: ASSISTANT,
  json: { action: "show.update", input: { id: b.show.id, patch: { name: "pwned" } }, summary: "x" } }));
cases.push(["post", "/assistant/act (sale naming B's show)", () => call("/v1/assistant/act", { method: "POST", cookie: A.cookie, headers: ASSISTANT,
  json: { action: "sale.create", input: { title: "x", showId: b.show.id }, summary: "x" } })]);
// The catalogue (Site 3.0 stage 1): A can't publish, draft, reorder or relabel B's works and pictures.
attempt("post", "/artworks/{id}/publish", () => call(`/v1/artworks/${b.artwork.id}/publish`, { method: "POST", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("post", "/artworks/{id}/unpublish", () => call(`/v1/artworks/${b.artwork.id}/unpublish`, { method: "POST", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("post", "/artworks/{id}/draft", () => call(`/v1/artworks/${b.artwork.id}/draft`, { method: "POST", cookie: A.cookie, headers: ASSISTANT, json: { description: "pwned" } }));
attempt("patch", "/files/{id}", () => call(`/v1/files/${b.file.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "2" }, json: { altText: "pwned" } }));
attempt("post", "/files/reorder", () => call("/v1/files/reorder", { method: "POST", cookie: A.cookie, json: { entityType: "artwork", entityId: b.artwork.id, fileIds: [b.file.id] } }));
// Collectors (Site 3.0 stage 6): B's collectors, links, commissions, followers and first look, from A.
const aSlug = () => studioSlug(A.studioId);
const bFile = () => b.firstLook.file.id;
attempt("get", "/collectors/{id}", () => call(`/v1/collectors/${b.collector.id}`, { cookie: A.cookie }));
attempt("post", "/collectors/{id}/link", () => call(`/v1/collectors/${b.collector.id}/link`, { method: "POST", cookie: A.cookie }));
attempt("post", "/collectors/{id}/unlink", () => call(`/v1/collectors/${b.collector.id}/unlink`, { method: "POST", cookie: A.cookie }));
attempt("post", "/collectors/{id}/invite", () => call(`/v1/collectors/${b.collector.id}/invite`, { method: "POST", cookie: A.cookie, json: {} }));
attempt("post", "/artworks/{id}/owner", () => call(`/v1/artworks/${b.forSale.work.id}/owner`, { method: "POST", cookie: A.cookie, json: { clientId: null } }));
attempt("post", "/artworks/{id}/first-look", () => call(`/v1/artworks/${b.firstLook.work.id}/first-look`, { method: "POST", cookie: A.cookie, json: { until: null } }));
attempt("patch", "/commissions/{id}", () => call(`/v1/commissions/${b.commission.id}`, { method: "PATCH", cookie: A.cookie, headers: { "If-Match": "1" }, json: { title: "pwned" } }));
attempt("delete", "/commissions/{id}", () => call(`/v1/commissions/${b.commission.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": "1" } }));
attempt("post", "/commissions", () => call("/v1/commissions", { method: "POST", cookie: A.cookie, json: { clientId: b.collector.id, title: "A's, for B's client" } }));
// B's tokens on A's site: nothing.
attempt("get", "/public/studios/{slug}/collectors/{token}", async () => call(`/v1/public/studios/${await aSlug()}/collectors/${b.linkToken}`));
attempt("post", "/public/studios/{slug}/collectors/{token}/visit", async () =>
  call(`/v1/public/studios/${await aSlug()}/collectors/${b.linkToken}/visit`, { method: "POST", headers: { "x-visitor-key": "a".repeat(32) } }));
attempt("get", "/public/studios/{slug}/collectors/{token}/images/{fileId}/{file}", async () =>
  call(`/v1/public/studios/${await aSlug()}/collectors/${b.linkToken}/images/${bFile()}/480.webp`));
attempt("get", "/public/studios/{slug}/followers/{token}", async () => call(`/v1/public/studios/${await aSlug()}/followers/${b.followerToken}`));
attempt("post", "/public/studios/{slug}/followers/{token}/stop", async () => call(`/v1/public/studios/${await aSlug()}/followers/${b.followerToken}/stop`, { method: "POST" }));
attempt("get", "/public/studios/{slug}/followers/{token}/images/{fileId}/{file}", async () =>
  call(`/v1/public/studios/${await aSlug()}/followers/${b.followerToken}/images/${bFile()}/480.webp`));
attempt("post", "/public/studios/{slug}/followers/{token}/perks", async () =>
  call(`/v1/public/studios/${await aSlug()}/followers/${b.followerToken}/perks`, { method: "POST", json: { perks: ["shows"] } }));
attempt("post", "/followers/{id}/circle-record", async () => {
  const id = await env.DB.prepare("SELECT id FROM followers WHERE token = ?").bind(b.followerToken).first<string>("id");
  return call(`/v1/followers/${id}/circle-record`, { method: "POST", cookie: A.cookie, json: { termStartsOn: "2026-01-01" } });
});
attempt("get", "/public/studios/{slug}/shows/{id}", async () => call(`/v1/public/studios/${await aSlug()}/shows/${b.show.id}`));
// B's token with a picture of a work B's collector doesn't own and isn't in first look: nothing either.
cases.push(["get", "/public/studios/{slug}/collectors/{token}/images (B's private file)", async () =>
  call(`/v1/public/studios/${await studioSlug(B.studioId)}/collectors/${b.linkToken}/images/${b.file.id}/480.webp`)]);
attempt("post", "/auth/studio", () => call("/v1/auth/studio", { method: "POST", cookie: A.cookie, json: { studioId: B.studioId } }));

describe("studio A can't reach studio B", () => {
  it.each(cases)("%s %s → 404, B unchanged", async (_m, _p, fn) => {
    const before = await snapshotB();
    const res = await fn();
    expect(res.status).toBe(404);
    expect(res.data.error.code).toBe("not_found");
    expect(await snapshotB()).toEqual(before);
  });

  it("sync push with B's ids is rejected per op, and B is unchanged", async () => {
    covered.add("post /sync/push");
    const before = await snapshotB();
    const ops = [
      { opId: newId(), action: "artwork.update", entityId: b.artwork.id, baseVersion: 1, input: { patch: { title: "pwned" } } },
      { opId: newId(), action: "artwork.delete", entityId: b.artwork.id, baseVersion: 1, input: {} },
      { opId: newId(), action: "artwork.mark_sold", entityId: b.artwork.id, baseVersion: null, input: { artworkId: b.artwork.id, priceCents: 1 } },
      { opId: newId(), action: "show.add_artwork", entityId: newId(), baseVersion: null, input: { showId: b.show.id, artworkId: b.artwork.id } },
      { opId: newId(), action: "sale.update", entityId: b.sale.id, baseVersion: 1, input: { patch: { priceCents: 1 } } },
      { opId: newId(), action: "sale.create", entityId: newId(), baseVersion: null, input: { showId: b.show.id } },
      { opId: newId(), action: "show.restore", entityId: b.show.id, baseVersion: null, input: { id: b.show.id } },
      { opId: newId(), action: "placement.update", entityId: b.placement.id, baseVersion: 1, input: { patch: { name: "pwned" } } },
      { opId: newId(), action: "placement.delete", entityId: b.placement.id, baseVersion: 1, input: {} },
      { opId: newId(), action: "board.update", entityId: b.board.id, baseVersion: 1, input: { patch: { name: "pwned" } } },
      { opId: newId(), action: "board.delete", entityId: b.board.id, baseVersion: 1, input: {} },
      { opId: newId(), action: "pin.update", entityId: b.pin.id, baseVersion: 1, input: { patch: { title: "pwned" } } },
      { opId: newId(), action: "pin.delete", entityId: b.pin.id, baseVersion: 1, input: {} },
      { opId: newId(), action: "pin.create", entityId: newId(), baseVersion: null, input: { boardId: b.board.id, kind: "idea", note: "x" } },
      { opId: newId(), action: "pin.save", entityId: newId(), baseVersion: null, input: { pins: [{ boardId: b.board.id, kind: "idea", note: "x" }] } },
      { opId: newId(), action: "pin.restore", entityId: b.deletedPin.id, baseVersion: null, input: { id: b.deletedPin.id } },
      { opId: newId(), action: "feedback.update", entityId: b.feedback.id, baseVersion: 1, input: { patch: { text: "pwned" } } },
      { opId: newId(), action: "feedback.create", entityId: newId(), baseVersion: null, input: { boardId: b.board.id, text: "x" } },
      { opId: newId(), action: "feedback.star", entityId: newId(), baseVersion: null, input: { pinId: b.pin.id, starred: true } },
    ];
    // One push answers SYNC_PUSH_MAX_OPS ops (D-050), so send them the way a device would.
    const results: any[] = [];
    for (let i = 0; i < ops.length; i += SYNC_PUSH_MAX_OPS) {
      results.push(...(await call("/v1/sync/push", { method: "POST", cookie: A.cookie, json: { ops: ops.slice(i, i + SYNC_PUSH_MAX_OPS) } })).data.results);
    }
    expect(results.map((r: any) => [r.status, r.error?.code])).toEqual(ops.map(() => ["rejected", "not_found"]));
    expect(await snapshotB()).toEqual(before);
  });

  it("sync pull never returns B's records", async () => {
    covered.add("get /sync/pull");
    const res = await call("/v1/sync/pull?since=0&limit=500", { cookie: A.cookie });
    const bIds = new Set([b.artwork.id, b.client.id, b.show.id, b.sale.id, b.file.id, b.placement.id, b.placementFile.id, B.studioId,
      b.board.id, b.pin.id, b.pinFile.id, b.feedback.id, b.deletedPin.id]);
    expect(res.data.changes.filter((c: any) => bIds.has(c.entityId))).toEqual([]);
  });

  it("A's own file can't be attached to B's artwork", async () => {
    const up = (await call("/v1/files/upload-url", { method: "POST", cookie: A.cookie, json: { name: "a.jpg", contentType: "image/jpeg", size: 3 } })).data;
    await call(up.uploadUrl.replace(BASE, ""), { method: "PUT", body: "abc", headers: { "Content-Length": "3" } });
    const before = await snapshotB();
    const res = await call(`/v1/files/${up.file.id}/attach`, { method: "POST", cookie: A.cookie, json: { entityType: "artwork", entityId: b.artwork.id } });
    expect(res.status).toBe(404);
    expect(await snapshotB()).toEqual(before);
  });

  it("A's own file can't be attached to B's card", async () => {
    const up = (await call("/v1/files/upload-url", { method: "POST", cookie: A.cookie, json: { name: "a.jpg", contentType: "image/jpeg", size: 3 } })).data;
    await call(up.uploadUrl.replace(BASE, ""), { method: "PUT", body: "abc", headers: { "Content-Length": "3" } });
    const before = await snapshotB();
    const res = await call(`/v1/files/${up.file.id}/attach`, { method: "POST", cookie: A.cookie, json: { entityType: "pin", entityId: b.pin.id } });
    expect(res.status).toBe(404);
    expect(await snapshotB()).toEqual(before);
  });

  it("A's own file can't be attached to B's placement", async () => {
    const up = (await call("/v1/files/upload-url", { method: "POST", cookie: A.cookie, json: { name: "a.jpg", contentType: "image/jpeg", size: 3 } })).data;
    await call(up.uploadUrl.replace(BASE, ""), { method: "PUT", body: "abc", headers: { "Content-Length": "3" } });
    const before = await snapshotB();
    const res = await call(`/v1/files/${up.file.id}/attach`, { method: "POST", cookie: A.cookie, json: { entityType: "placement", entityId: b.placement.id } });
    expect(res.status).toBe(404);
    expect(await snapshotB()).toEqual(before);
  });

  /** A link of A's own: the public routes act through a token, never a session (D-090). */
  let aLink: { token: string } | null = null;
  const mine = async () => {
    if (!aLink) {
      const board = (await call("/v1/boards", { method: "POST", cookie: A.cookie, json: { name: "A's shared" } })).data;
      aLink = (await call("/v1/shares", { method: "POST", cookie: A.cookie, json: { boardId: board.id, permission: "contribute" } })).data;
    }
    return aLink!.token;
  };
  const guest = { "x-guest-id": "t".repeat(20) };

  // List and create routes take no id: prove they only ever see or write A's studio.
  for (const [method, path, check] of [
    ["get", "/shares", async () => {
      expect((await call("/v1/shares", { cookie: A.cookie })).data.items.map((x: any) => x.id)).not.toContain(b.share.id);
      expect((await call(`/v1/shares?boardId=${b.board.id}`, { cookie: A.cookie })).data.items).toEqual([]);
    }],
    ["post", "/shares", async () => {
      expect((await call("/v1/shares", { method: "POST", cookie: A.cookie, json: { boardId: b.board.id, permission: "view" } })).status).toBe(404);
      expect((await call("/v1/shares", { method: "POST", cookie: A.cookie, json: { boardId: b.board.id, permission: "view", pinIds: [b.pin.id] } })).status).toBe(404);
    }],
    // A's link, naming B's records: nothing of B's is shown, served or changed.
    ["get", "/public/shares/{token}", async () => {
      const got = (await call(`/v1/public/shares/${await mine()}`, { headers: guest })).data;
      expect(JSON.stringify(got)).not.toMatch(new RegExp(`${b.pin.id}|${b.pinFile.id}|B's`));
    }],
    ["post", "/public/shares/{token}/unlock", async () => {
      expect((await call(`/v1/public/shares/${await mine()}/unlock`, { method: "POST", json: { password: "x" } })).status).toBe(200);
    }],
    ["get", "/public/shares/{token}/files/{fileId}", async () => {
      expect((await call(`/v1/public/shares/${await mine()}/files/${b.pinFile.id}`, { headers: guest })).status).toBe(404);
    }],
    ["post", "/public/shares/{token}/feedback", async () => {
      const t = await mine();
      expect((await call(`/v1/public/shares/${t}/feedback`, { method: "POST", headers: guest, json: { pin_id: b.pin.id, text: "x" } })).status).toBe(404);
      expect((await call(`/v1/public/shares/${t}/feedback`, { method: "POST", headers: guest, json: { pin_id: b.pin.id, starred: true } })).status).toBe(404);
    }],
    ["post", "/public/shares/{token}/pins", async () => {
      const r = await call(`/v1/public/shares/${await mine()}/pins?name=T`, { method: "POST", headers: guest, json: { note: "x" } });
      expect((await call(`/v1/pins/${r.data.pin.id}`, { cookie: A.cookie })).data.studioId).toBe(A.studioId);
    }],
    ["delete", "/public/shares/{token}/pins/{id}", async () => {
      expect((await call(`/v1/public/shares/${await mine()}/pins/${b.pin.id}`, { method: "DELETE", headers: guest })).status).toBe(404);
    }],
    // Public catalogue (Site 3.0): no sign-in; A's studio slug never returns B's works or pictures.
    ["get", "/public/studios/{slug}/artworks", async () => {
      const slug = await studioSlug(A.studioId);
      for (const q of ["", "?collection=B's%20birds", "?tag=b-tag"]) {
        const got = await call(`/v1/public/studios/${slug}/artworks${q}`);
        expect(got.status).toBe(200);
        expect(got.data.items).toEqual([]);
      }
    }],
    ["get", "/public/studios/{slug}/artworks/{artworkSlug}", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/artworks/${b.public.work.slug}`)).status).toBe(404);
    }],
    ["get", "/public/studios/{slug}/collections", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/collections`)).data.items).toEqual([]);
    }],
    ["get", "/public/studios/{slug}/images/{fileId}/{file}", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/images/${b.public.file.id}/480.webp`)).status).toBe(404);
      expect((await call(`/v1/public/studios/${await studioSlug(B.studioId)}/images/${b.public.file.id}/480.webp`)).status).toBe(200);
    }],
    ["get", "/public/studios/{slug}", async () => {
      const got = (await call(`/v1/public/studios/${await studioSlug(A.studioId)}`)).data;
      expect(JSON.stringify(got)).not.toContain("B's");
      expect(got.phone).toBeNull();
    }],
    // Show pages (D-182): B's published show page and its works never show under A's slug.
    ["get", "/public/studios/{slug}/show-pages", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/show-pages`)).data.items).toEqual([]);
      expect((await call(`/v1/public/studios/${await studioSlug(B.studioId)}/show-pages`)).data.items).toHaveLength(1);
    }],
    ["get", "/public/studios/{slug}/show-pages/{showSlug}", async () => {
      const page = (await call(`/v1/shows/${b.show.id}`, { cookie: B.cookie })).data.meta.publicPage;
      expect(page?.slug).toBeTruthy();
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/show-pages/${page.slug}`)).status).toBe(404);
      // An A show can't name B's photo.
      const mine = (await call("/v1/shows", { method: "POST", cookie: A.cookie, json: { name: "A's show" } })).data;
      expect((await call("/v1/actions/show.set_page", { method: "POST", cookie: A.cookie,
        json: { showId: mine.id, version: mine.version, published: true, photos: [b.banner.work.id] } })).status).toBe(400);
      await call(`/v1/shows/${mine.id}`, { method: "DELETE", cookie: A.cookie, headers: { "If-Match": String(mine.version) } });
    }],
    ["get", "/public/studios/{slug}/site-photos", async () => {
      // Even when A's own settings name B's works, A's site never shows them.
      const as = (await call("/v1/settings", { cookie: A.cookie })).data;
      const put = await call("/v1/settings", { method: "PATCH", cookie: A.cookie, headers: { "If-Match": String(as.version) },
        json: { meta: { ...as.meta, site: { photos: { "home.hero": [b.banner.work.id, b.public.work.id] } } } } });
      expect(put.status).toBe(200);
      const got = (await call(`/v1/public/studios/${await studioSlug(A.studioId)}/site-photos`)).data;
      expect(got.places).toEqual({ "home.hero": [] });
      const theirs = (await call(`/v1/public/studios/${await studioSlug(B.studioId)}/site-photos`)).data;
      expect(theirs.places["home.hero"].map((p: any) => p.title)).toEqual(["B's banner", "B's public heron"]);
    }],
    // The visitor routes (Site 3.0 stage 3): A's slug never reaches B's visitors, pages, leads or catalogue, and B's
    // visitor key means nothing on A's site.
    ["get", "/public/studios/{slug}/assistant", async () => {
      expect(JSON.stringify((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/assistant`)).data)).not.toContain("B's");
    }],
    ["get", "/public/studios/{slug}/digest", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/digest`)).data.works.map((w: any) => w.title)).not.toContain("B's public heron");
    }],
    ["get", "/public/studios/{slug}/pages/{token}", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/pages/${b.page.token}`)).status).toBe(404);
    }],
    ["get", "/public/studios/{slug}/visitor", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor`, { headers: { "x-visitor-key": BVISITOR } })).data)
        .toEqual({ email: null, threadId: null, messages: [] });
    }],
    ["post", "/public/studios/{slug}/visitor/email-code", async () => {
      let lastMail = "";
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_u: any, init?: RequestInit) => {
    try { lastMail = String(JSON.parse(String(init?.body)).text ?? ""); } catch { /* not a mail */ }
    return Response.json({ id: "email" });
  });
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/email-code`, { method: "POST", headers: { "x-visitor-key": BVISITOR }, json: { email: "x@example.test" } })).status).toBe(204);
      vi.restoreAllMocks();
    }],
    ["post", "/public/studios/{slug}/visitor/email-verify", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/email-verify`, { method: "POST", headers: { "x-visitor-key": BVISITOR }, json: { email: "x@example.test", code: "000000" } })).status).toBe(400);
    }],
    ["post", "/public/studios/{slug}/visitor/pages", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/pages`, { method: "POST", headers: { "x-visitor-key": BVISITOR }, json: { title: "x", works: [b.public.work.slug] } })).status).toBe(404);
    }],
    ["post", "/public/studios/{slug}/visitor/leads", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/leads`, { method: "POST", headers: { "x-visitor-key": BVISITOR }, json: { kind: "inquiry", works: [b.public.work.slug], email: "x@example.test" } })).status).toBe(404);
    }],
    ["post", "/public/studios/{slug}/visitor/turn-failed", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/turn-failed`, { method: "POST", headers: ASSISTANT })).status).toBe(204);
    }],
    ["post", "/public/studios/{slug}/visitor/turn-start", async () => {
      const got = (await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/turn-start`, { method: "POST", headers: { ...ASSISTANT, "x-visitor-key": BVISITOR }, json: {} })).data;
      expect(got.history).toEqual([]);
      expect(got.threadId).not.toBe(b.visitorThread);
    }],
    ["post", "/public/studios/{slug}/visitor/turn", async () => {
      // A's visitor (B's key on A's site) can't write into B's thread: it's another studio's, so it starts fresh in A.
      const r = await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/turn`, { method: "POST", headers: { ...ASSISTANT, "x-visitor-key": BVISITOR }, json: {
        threadId: b.visitorThread, user: "x", reply: "y", works: [], askArtist: false, fixed: 0, model: "claude-haiku-5-5",
        usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 } } });
      expect(r.status).toBe(200);
    }],
    ["get", "/orders", async () => expect((await call("/v1/orders?status=all", { cookie: A.cookie })).data.items).toEqual([])],
    ["get", "/public/studios/{slug}/checkout", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/checkout`)).data).toMatchObject({ enabled: false, methods: [] });
    }],
    ["get", "/public/studios/{slug}/shipping", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/shipping`)).status).toBe(200);
    }],
    ["post", "/public/studios/{slug}/shipping/quote", async () => {
      // B's piece quoted on A's site: A doesn't have it, so it can't ship.
      const r = await call(`/v1/public/studios/${await studioSlug(A.studioId)}/shipping/quote`, { method: "POST", headers: { "x-visitor-key": BVISITOR },
        json: { works: [b.forSale.work.slug] } });
      expect(r.data).toMatchObject({ ok: false, lines: [], subtotalCents: 0, blocked: [{ slug: b.forSale.work.slug }] });
    }],
    ["post", "/public/studios/{slug}/visitor/orders", async () => {
      // B's piece on A's site: not found, and nothing is set aside in B.
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/orders`, { method: "POST", headers: { "x-visitor-key": BVISITOR },
        json: { work: b.forSale.work.slug, method: "card" } })).status).toBe(400);
    }],
    ["get", "/public/studios/{slug}/visitor/orders/{id}", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/visitor/orders/${b.order.id}`, { headers: { "x-visitor-key": BVISITOR } })).status).toBe(404);
    }],
    ["post", "/square/webhook", async () => {
      // Unsigned: refused before anything is read.
      const body = JSON.stringify({ type: "payment.updated", event_id: "e", data: { object: { payment: { status: "COMPLETED", order_id: "x" } } } });
      expect((await call("/v1/square/webhook", { method: "POST", body, headers: { "content-type": "application/json" } })).status).toBe(401);
    }],
    ["get", "/leads", async () => expect((await call("/v1/leads?status=all", { cookie: A.cookie })).data.items).toEqual([])],
    ["get", "/site/assistant-usage", async () => {
      // Only A's own turns (the visitor case above may have made one), never B's.
      const mine = Number((await env.DB.prepare("SELECT coalesce(sum(turns), 0) AS n FROM assistant_usage WHERE studio_id = ?").bind(A.studioId).first("n")) ?? 0);
      expect((await call("/v1/site/assistant-usage", { cookie: A.cookie })).data.turns).toBe(mine);
    }],
    ["get", "/artworks", async () => expect((await call("/v1/artworks", { cookie: A.cookie })).data.items).toEqual([])],
    ["get", "/clients", async () => expect((await call("/v1/clients", { cookie: A.cookie })).data.items).toEqual([])],
    ["get", "/activity", async () => {
      expect((await call("/v1/activity", { cookie: A.cookie })).data.items.every((e: any) => e.entityId !== b.artwork.id)).toBe(true);
      expect((await call(`/v1/activity?entityId=${b.artwork.id}`, { cookie: A.cookie })).data.items).toEqual([]);
    }],
    // Visitor numbers (card G): A's slug never counts B's piece, and A reads only A's numbers.
    ["post", "/public/studios/{slug}/counts", async () => {
      const r = await call(`/v1/public/studios/${await studioSlug(A.studioId)}/counts`, { method: "POST", json: { kind: "view", work: b.public.work.slug } });
      expect(r.status).toBe(204);
    }],
    ["get", "/site/counts", async () => {
      const got = (await call("/v1/site/counts", { cookie: A.cookie })).data;
      expect(got.totals.view).toBe(0);
      expect(got.topWorks).toEqual([]);
    }],
    ["get", "/settings", async () => expect((await call("/v1/settings", { cookie: A.cookie })).data.studioId).toBe(A.studioId)],
    ["patch", "/settings", async () => {
      const v = (await call("/v1/settings", { cookie: A.cookie })).data.version;
      await call("/v1/settings", { method: "PATCH", cookie: A.cookie, headers: { "If-Match": String(v) }, json: { emailTone: "warm" } });
    }],
    ["post", "/artworks", async () => {
      // B's Idempotency-Key, reused by A, must not replay B's record.
      const res = await call("/v1/artworks", { method: "POST", cookie: A.cookie, headers: { "Idempotency-Key": b.opKey }, json: { title: "A keyed" } });
      expect(res.data).toMatchObject({ title: "A keyed", studioId: A.studioId });
    }],
    ["get", "/shows", async () => expect((await call("/v1/shows", { cookie: A.cookie })).data.items).toEqual([])],
    ["post", "/shows", async () => expect((await call("/v1/shows", { method: "POST", cookie: A.cookie, json: { name: "A's" } })).data.studioId).toBe(A.studioId)],
    ["get", "/sales", async () => expect((await call("/v1/sales", { cookie: A.cookie })).data.items).toEqual([])],
    ["post", "/sales", async () => expect((await call("/v1/sales", { method: "POST", cookie: A.cookie, json: { title: "A's" } })).data.studioId).toBe(A.studioId)],
    ["get", "/placements", async () => expect((await call("/v1/placements", { cookie: A.cookie })).data.items).toEqual([])],
    ["post", "/placements", async () => expect((await call("/v1/placements", { method: "POST", cookie: A.cookie,
      json: { name: "A's booth", format: "booth-studio/1" } })).data.studioId).toBe(A.studioId)],
    ["post", "/actions/placement.build", async () => {
      // A booth built by A is A's.
      const made = (await call("/v1/actions/placement.build", { method: "POST", cookie: A.cookie, json: { name: "A's built booth" } })).data.result;
      expect(made.studioId).toBe(A.studioId);
    }],
    ["get", "/boards", async () => expect((await call("/v1/boards", { cookie: A.cookie })).data.items.map((x: any) => x.id)).not.toContain(b.board.id)],
    ["post", "/boards", async () => expect((await call("/v1/boards", { method: "POST", cookie: A.cookie, json: { name: "A's" } })).data.studioId).toBe(A.studioId)],
    ["get", "/pins", async () => {
      expect((await call(`/v1/pins?boardId=${b.board.id}`, { cookie: A.cookie })).data.items).toEqual([]);
      expect((await call("/v1/pins", { cookie: A.cookie })).data.items.map((x: any) => x.id)).not.toContain(b.pin.id);
    }],
    ["post", "/pins", async () => {
      const board = (await call("/v1/boards", { method: "POST", cookie: A.cookie, json: { name: "A's" } })).data;
      expect((await call("/v1/pins", { method: "POST", cookie: A.cookie, json: { boardId: board.id, kind: "idea", note: "a" } })).data.studioId).toBe(A.studioId);
    }],
    ["get", "/feedback", async () => expect((await call(`/v1/feedback?boardId=${b.board.id}`, { cookie: A.cookie })).data.items).toEqual([])],
    ["post", "/feedback", async () => {
      const board = (await call("/v1/boards", { method: "POST", cookie: A.cookie, json: { name: "A's" } })).data;
      expect((await call("/v1/feedback", { method: "POST", cookie: A.cookie, json: { boardId: board.id, text: "a" } })).data.studioId).toBe(A.studioId);
    }],
    ["get", "/artworks/shipping", async () => {
      const items = (await call("/v1/artworks/shipping", { cookie: A.cookie })).data.items;
      expect(items.map((x: any) => x.title)).not.toContain("B's small heron");
    }],
    ["get", "/artworks/collections", async () => {
      expect((await call("/v1/artworks/collections", { cookie: A.cookie })).data.items.map((x: any) => x.name)).not.toContain("B's collection");
    }],
    ["post", "/clients", async () => expect((await call("/v1/clients", { method: "POST", cookie: A.cookie, json: { name: "A's" } })).data.studioId).toBe(A.studioId)],
    ["get", "/assistant/proposals", async () => expect((await call("/v1/assistant/proposals", { cookie: A.cookie })).data.items).toEqual([])],
    ["get", "/shows/dates", async () => {
      // B's undated show is never in A's list, dated or not.
      expect((await call("/v1/shows/dates", { cookie: A.cookie })).data.items.map((s: any) => s.id)).not.toContain(b.show.id);
      expect((await call("/v1/shows/dates?by=startsOn", { cookie: A.cookie })).data.items.map((s: any) => s.id)).not.toContain(b.show.id);
    }],
    ["get", "/search", async () => expect((await call("/v1/search?q=B's", { cookie: A.cookie })).data.items).toEqual([])],
    ["get", "/assistant/tools", async () => {
      // B set show.create to confirm; A's tools still say auto.
      const tools = (await call("/v1/assistant/tools?app=show-tracker", { cookie: A.cookie })).data.tools;
      expect(tools.find((t: any) => t.name === "show_create").level).toBe("auto");
    }],
    ["get", "/assistant/policy", async () => {
      const items = (await call("/v1/assistant/policy", { cookie: A.cookie })).data.items;
      expect(items.find((p: any) => p.action === "show.create").studioLevel).toBeNull();
    }],
    ["put", "/assistant/policy/{action}", async () => {
      expect((await call("/v1/assistant/policy/show.create", { method: "PUT", cookie: A.cookie, json: { level: "never" } })).status).toBe(200);
    }],
    ["get", "/assistant/thread", async () => {
      const t = (await call("/v1/assistant/thread", { cookie: A.cookie })).data;
      expect(t.threadId).not.toBe(b.thread);
      expect(t.messages).toEqual([]);
      // B's conversation by id: not found for A.
      expect((await call(`/v1/assistant/thread?id=${b.thread}`, { cookie: A.cookie })).status).toBe(404);
    }],
    ["get", "/assistant/threads", async () => {
      expect((await call("/v1/assistant/threads", { cookie: A.cookie })).data.items.map((t: any) => t.title)).not.toContain("B's words");
    }],
    ["post", "/assistant/thread/messages", async () => {
      // Even naming B's thread id, the message lands in A's studio, as A's.
      expect((await call("/v1/assistant/thread/messages", { method: "POST", cookie: A.cookie, headers: ASSISTANT,
        json: { threadId: b.thread, app: null, messages: [{ role: "user", content: "A's words" }] } })).status).toBe(200);
      expect((await call("/v1/assistant/thread", { cookie: B.cookie })).data.messages.map((m: any) => m.content)).toEqual(["B's words"]);
    }],
    ["get", "/collectors", async () => {
      expect((await call("/v1/collectors", { cookie: A.cookie })).data.items.map((x: any) => x.id)).not.toContain(b.collector.id);
    }],
    ["get", "/followers", async () => expect((await call("/v1/followers", { cookie: A.cookie })).data.items).toEqual([])],
    ["post", "/first-look/announce", async () => {
      // A has nothing in first look; B's work is never announced from A.
      expect((await call("/v1/first-look/announce", { method: "POST", cookie: A.cookie, json: {} })).status).toBe(400);
    }],
    ["post", "/public/studios/{slug}/follow/email-code", async () => {
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/follow/email-code`, { method: "POST", headers: { "x-visitor-key": BVISITOR },
        json: { email: "b-fan@example.test", website: "trap" } })).status).toBe(204);
    }],
    ["post", "/public/studios/{slug}/follow/verify", async () => {
      // B's follower's code doesn't follow A.
      expect((await call(`/v1/public/studios/${await studioSlug(A.studioId)}/follow/verify`, { method: "POST", headers: { "x-visitor-key": BVISITOR },
        json: { email: "b-fan@example.test", code: b.followCode } })).status).toBe(400);
    }],
    ["post", "/files/upload-url", async () => {
      const res = await call("/v1/files/upload-url", { method: "POST", cookie: A.cookie, json: { name: "x.jpg", contentType: "image/jpeg", size: 1 } });
      expect(res.data.file.studioId).toBe(A.studioId);
    }],
  ] as const) {
    covered.add(`${method} ${path}`);
    it(`${method.toUpperCase()} ${path} stays inside A's studio`, async () => {
      const before = await snapshotB();
      await check();
      expect(await snapshotB()).toEqual(before);
    });
  }

  it("covers every route in the API", async () => {
    // Not studio-scoped: sign-in (no studio yet), /me and the password (the caller's own account),
    // the signed content links (the signature names one file), and the spec itself.
    const exempt = new Set([
      "post /auth/code", "post /auth/verify", "post /auth/logout", "get /me",
      "post /auth/password/login", "put /auth/password", "delete /auth/password",
      "put /files/{id}/content", "get /files/{id}/content",
    ]);
    const doc = (await call("/v1/openapi.json")).data;
    const all = Object.entries(doc.paths as Record<string, object>).flatMap(([p, ops]) => Object.keys(ops).map((m) => `${m} ${p}`));
    const missing = all.filter((r) => !covered.has(r) && !exempt.has(r));
    expect(missing).toEqual([]);
  });
});
