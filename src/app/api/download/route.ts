// Turns a Sketchfab model id into a short-lived download link.
// The Sketchfab token stays on the server (env var SKETCHFAB_API_TOKEN);
// the browser only ever sees Sketchfab's signed file URL, which expires in minutes.
import { NextResponse } from "next/server";

const MAX_DOWNLOAD = 60 * 1024 * 1024;
const headers = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  const uid = new URL(req.url).searchParams.get("uid") ?? "";
  if (!/^[0-9a-f]{32}$/.test(uid)) return NextResponse.json({ error: "Unknown model id." }, { status: 400, headers });
  const token = (process.env.SKETCHFAB_API_TOKEN || "").trim();
  if (!token) return NextResponse.json({ error: "Sketchfab downloads are not set up here yet (SKETCHFAB_API_TOKEN is missing)." }, { status: 503, headers });
  let reply: Response;
  try {
    reply = await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`, { headers: { Authorization: `Token ${token}` } });
  } catch {
    return NextResponse.json({ error: "Could not reach Sketchfab. Try again in a moment." }, { status: 502, headers });
  }
  if (reply.status === 429) return NextResponse.json({ error: "Sketchfab is rate-limiting downloads. Try again in a few minutes." }, { status: 429, headers });
  if (!reply.ok) return NextResponse.json({ error: `Sketchfab refused this download (HTTP ${reply.status}).` }, { status: reply.status === 404 ? 404 : 502, headers });
  const data = await reply.json();
  const asset = data.glb || data.gltf;
  if (!asset?.url) return NextResponse.json({ error: "No glTF/GLB download is offered for this model." }, { status: 422, headers });
  if ((asset.size || 0) > MAX_DOWNLOAD) return NextResponse.json({ error: "This model is over the 60 MB download limit." }, { status: 413, headers });
  let host = "";
  try { host = new URL(asset.url).hostname; } catch { /* invalid */ }
  if (!host.endsWith(".amazonaws.com") && !host.endsWith(".sketchfab.com")) return NextResponse.json({ error: "Unexpected download host." }, { status: 502, headers });
  return NextResponse.json({ url: asset.url, size: asset.size || 0, format: data.glb ? "glb" : "gltf" }, { headers });
}
