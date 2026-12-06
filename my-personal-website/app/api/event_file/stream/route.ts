import { NextRequest, NextResponse } from "next/server"
import { GoogleAuth } from "google-auth-library"
import { CACHE_PRIVATE_1H } from "@/lib/cache"
import { createServerSupabaseClient } from "@/lib/supabase-server"

const GCS_SERVICE_ACCOUNT_KEY = process.env.GCS_SERVICE_ACCOUNT_KEY
const GCS_EVENT_BUCKET = process.env.GCS_EVENT_BUCKET

async function isAuthorized(path: string, token: string | null): Promise<boolean> {
  const supabase = await createServerSupabaseClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (user) return true

  const slug = path.split("/")[0]
  if (!slug) return false

  const { data: event } = await supabase
    .from("events")
    .select("is_demo, view_token")
    .eq("slug", slug)
    .single()

  if (!event) return false
  if (event.is_demo) return true
  return !!(token && event.view_token === token)
}

export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get("path")
  if (!path) return NextResponse.json({ error: "No path" }, { status: 400 })
  if (!GCS_SERVICE_ACCOUNT_KEY) return NextResponse.json({ error: "No service key" }, { status: 500 })

  const token = req.nextUrl.searchParams.get("token")
  if (!await isAuthorized(path, token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const credentials = JSON.parse(GCS_SERVICE_ACCOUNT_KEY)
  const auth = new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/devstorage.read_only"],
  })
  const client = await auth.getClient()
  const gcsToken = await client.getAccessToken()

  const gcsUrl = `https://storage.googleapis.com/storage/v1/b/${GCS_EVENT_BUCKET}/o/${encodeURIComponent(path)}?alt=media`

  const headers: Record<string, string> = {
    Authorization: `Bearer ${gcsToken.token}`,
  }
  const range = req.headers.get("range")
  if (range) headers["Range"] = range

  const upstream = await fetch(gcsUrl, { headers })

  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json({ error: "GCS fetch failed" }, { status: upstream.status })
  }

  const responseHeaders: Record<string, string> = {
    "Content-Type": upstream.headers.get("content-type") ?? "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": CACHE_PRIVATE_1H,
  }

  const contentRange = upstream.headers.get("content-range")
  if (contentRange) responseHeaders["Content-Range"] = contentRange

  const contentLength = upstream.headers.get("content-length")
  if (contentLength) responseHeaders["Content-Length"] = contentLength

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  })
}
