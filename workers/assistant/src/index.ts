// studio-assistant (Phase 3): POST /assistant/chat streams one turn as
// server-sent events. Reaches studio-api only through its service binding,
// as the signed-in person (D-046); never touches the database.
import { makeDraftHandler } from "./draft";
import type { Env } from "./env";
import { type Model, anthropicModel, modelSettings } from "./model";
import { StudioError, studioFor } from "./studio";
import { type DeviceAction, type TurnEvent, type TurnInput, runTurn } from "./turn";
import { handleVisitor } from "./visitor";

/** Device actions an app may declare (D-079): names the model sees, schemas it fills. */
const MAX_DEVICE_ACTIONS = 40;
const MAX_DEVICE_SCHEMA_CHARS = 4000;

function parseDeviceActions(raw: unknown): DeviceAction[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_DEVICE_ACTIONS) return `Declare up to ${MAX_DEVICE_ACTIONS} device actions`;
  const out: DeviceAction[] = [];
  for (const d of raw as { name?: unknown; description?: unknown; inputSchema?: unknown }[]) {
    const schema = d?.inputSchema as { type?: unknown } | undefined;
    if (typeof d?.name !== "string" || !/^[a-z][a-z_]{0,39}$/.test(d.name)) return "A device action needs a name of a-z and _ (up to 40)";
    if (typeof d.description !== "string" || !d.description.trim()) return `Device action ${d.name} needs a description`;
    if (!schema || typeof schema !== "object" || schema.type !== "object" || JSON.stringify(schema).length > MAX_DEVICE_SCHEMA_CHARS) {
      return `Device action ${d.name} needs an object input schema under ${MAX_DEVICE_SCHEMA_CHARS} characters`;
    }
    if (out.some((o) => o.name === d.name)) return `Device action ${d.name} is declared twice`;
    out.push({ name: d.name, description: d.description.slice(0, 1000), inputSchema: schema as Record<string, unknown> });
  }
  return out;
}

interface ChatBody { threadId?: unknown; fresh?: unknown; message?: unknown; app?: unknown; today?: unknown; page?: unknown; record?: unknown; images?: unknown; appMap?: unknown; appData?: unknown; commands?: unknown; deviceActions?: unknown; deviceOutcomes?: unknown }

/** Pictures the app attaches to one message (D-071): the app shrinks them first. A PDF goes as it is (D-186). */
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"] as const;
const MAX_IMAGES = 3;
/** Base64 characters per picture: about 1.5 MB, well under the model's 5 MB. */
const MAX_IMAGE_CHARS = 2_000_000;
/** Base64 characters per PDF: about 4.5 MB, well under the model's 32 MB. */
const MAX_PDF_CHARS = 6_000_000;

function parseImages(raw: unknown): TurnInput["images"] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_IMAGES) return `Attach up to ${MAX_IMAGES} pictures`;
  const out: NonNullable<TurnInput["images"]> = [];
  for (const i of raw as { mediaType?: unknown; data?: unknown }[]) {
    const type = IMAGE_TYPES.find((t) => t === i?.mediaType);
    if (!type) return "A picture must be a JPEG, PNG, WebP or GIF, or a PDF";
    const max = type === "application/pdf" ? MAX_PDF_CHARS : MAX_IMAGE_CHARS;
    if (typeof i.data !== "string" || !i.data || i.data.length > max || !/^[A-Za-z0-9+/]+=*$/.test(i.data)) {
      return type === "application/pdf" ? "A PDF is too large or not base64; send one under 4 MB" : "A picture is too large or not base64; send it smaller";
    }
    out.push({ mediaType: type, data: i.data });
  }
  return out;
}

const json = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

function parse(body: ChatBody): TurnInput | string {
  const images = parseImages(body.images);
  if (typeof images === "string") return images;
  const deviceActions = parseDeviceActions(body.deviceActions);
  if (typeof deviceActions === "string") return deviceActions;
  const deviceOutcomes = Array.isArray(body.deviceOutcomes)
    ? body.deviceOutcomes.filter((o): o is string => typeof o === "string" && !!o.trim()).slice(0, 5).map((o) => o.slice(0, 200))
    : [];
  let message = typeof body.message === "string" ? body.message.trim() : "";
  // A picture on its own is a message too.
  if (!message && images?.length) message = images.length > 1 ? "(files attached)" : images[0]!.mediaType === "application/pdf" ? "(PDF attached)" : "(picture attached)";
  if (!message || message.length > 4000) return "Send a message of 1 to 4000 characters";
  const app = typeof body.app === "string" && /^[a-z0-9-]{1,40}$/.test(body.app) ? body.app : "studio";
  const today = typeof body.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const page = typeof body.page === "string" ? body.page.slice(0, 80) : undefined;
  const r = body.record as { type?: unknown; id?: unknown; label?: unknown; note?: unknown } | undefined;
  const record = r && typeof r.type === "string" && typeof r.id === "string" && typeof r.label === "string"
    ? { type: r.type.slice(0, 30), id: r.id.slice(0, 40), label: r.label.slice(0, 200), ...(typeof r.note === "string" && r.note ? { note: r.note.slice(0, 300) } : {}) } : undefined;
  // The app's own list of its tabs, bars and buttons (D-072): data, kept short.
  const appMap = typeof body.appMap === "string" && body.appMap.trim() ? body.appMap.slice(0, 15000) : undefined;
  const appData = typeof body.appData === "string" && body.appData.trim() ? body.appData.slice(0, 20000) : undefined;
  const threadId = typeof body.threadId === "string" && /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(body.threadId) ? body.threadId : undefined;
  // What the app runs on the device when asked (D-075); only names it knows.
  const commands = Array.isArray(body.commands) ? body.commands.filter((c): c is string => c === "open") : undefined;
  return { app, message, today, page, record, fresh: body.fresh === true, threadId, images, appMap, appData, ...(commands?.length ? { commands } : {}),
    ...(deviceActions.length ? { deviceActions } : {}), ...(deviceOutcomes.length ? { deviceOutcomes } : {}) };
}

/** Builds the Worker; tests pass their own model. */
export function makeHandler(modelFor: (env: Env) => Model = anthropicModel, webFetch?: (input: string, init?: RequestInit) => Promise<Response>) {
  const draft = makeDraftHandler(modelFor);
  return {
    async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
      const url = new URL(req.url);
      if (url.pathname === "/assistant/draft") return draft(req, env, ctx);
      // A visitor on a studio's public site (Site 3.0 stage 3): public data only, never an owner session (D-135).
      if (url.pathname === "/assistant/visitor") return handleVisitor(req, env, modelFor);
      if (url.pathname !== "/assistant/chat") return json(404, "not_found", "No such route");
      if (req.method !== "POST") return json(405, "bad_request", "POST a message");
      const input = parse((await req.json().catch(() => ({}))) as ChatBody);
      if (typeof input === "string") return json(400, "bad_request", input);
      const studio = studioFor(env, req.headers.get("cookie") ?? "");
      // Check sign-in before opening the stream, so the app gets a plain 401.
      try { await studio.thread(); } catch (err) {
        if (err instanceof StudioError) return json(err.status, err.code, err.message);
        throw err;
      }

      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter();
      const enc = new TextEncoder();
      const send = (e: TurnEvent) => { void writer.write(enc.encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`)); };
      ctx.waitUntil((async () => {
        try {
          await runTurn({ studio, model: modelFor(env), settings: modelSettings(env), ...(webFetch ? { fetch: webFetch } : {}) }, input, send);
        } catch (err) {
          console.error("assistant turn failed", err);
        } finally {
          await writer.close().catch(() => {});
        }
      })());
      return new Response(readable, {
        headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" },
      });
    },
  };
}

export default makeHandler() satisfies ExportedHandler<Env>;
