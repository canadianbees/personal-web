import { NextRequest, NextResponse } from "next/server"
import { createServerSupabaseClient } from "@/lib/supabase-server"

const EVENT_WALL_API_URL = process.env.EVENT_WALL_API_URL
const EVENT_WALL_API_SECRET = process.env.EVENT_WALL_API_SECRET

const headers = () => ({ "api-secret": EVENT_WALL_API_SECRET! })

async function checkUploadToken(eventSlug: string, token: string | null): Promise<boolean> {
  const supabase = await createServerSupabaseClient()
  const { data: event } = await supabase
    .from("events")
    .select("is_demo, upload_token")
    .eq("slug", eventSlug)
    .single()

  if (!event) return false
  if (event.is_demo) return true
  return !!(token && event.upload_token === token)
}

export async function POST(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const action = searchParams.get("action")

  try {
    if (action === "init") {
      const eventSlug = searchParams.get("event_slug")!
      const eventId = searchParams.get("event_id")!
      const contentType = searchParams.get("content_type")!
      const token = searchParams.get("upload_token")

      if (!await checkUploadToken(eventSlug, token)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }

      const res = await fetch(
        `${EVENT_WALL_API_URL}/upload/init?event_slug=${encodeURIComponent(eventSlug)}&event_id=${encodeURIComponent(eventId)}&content_type=${encodeURIComponent(contentType)}`,
        { method: "POST", headers: headers() }
      )
      if (!res.ok) return NextResponse.json({ error: await res.text() }, { status: res.status })
      return NextResponse.json(await res.json())
    }

    if (action === "process") {
      const eventSlug = searchParams.get("event_slug")!
      const eventId = searchParams.get("event_id")!
      const gcsPath = searchParams.get("gcs_path")!
      const contentType = searchParams.get("content_type")!
      const token = searchParams.get("upload_token")

      if (!await checkUploadToken(eventSlug, token)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }

      const res = await fetch(
        `${EVENT_WALL_API_URL}/upload/process?event_slug=${encodeURIComponent(eventSlug)}&event_id=${encodeURIComponent(eventId)}&gcs_path=${encodeURIComponent(gcsPath)}&content_type=${encodeURIComponent(contentType)}`,
        { method: "POST", headers: headers() }
      )
      if (!res.ok) return NextResponse.json({ error: await res.text() }, { status: res.status })
      return NextResponse.json(await res.json())
    }

    if (action === "batch-init") {
      const body = await req.json() as { event_slug: string; event_id: string; upload_token?: string; files: unknown[] }

      if (!await checkUploadToken(body.event_slug, body.upload_token ?? null)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }

      const forwardBody = { event_slug: body.event_slug, event_id: body.event_id, files: body.files }
      const res = await fetch(`${EVENT_WALL_API_URL}/upload/batch-init`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify(forwardBody),
      })
      if (!res.ok) return NextResponse.json({ error: await res.text() }, { status: res.status })
      return NextResponse.json(await res.json())
    }

    if (action === "batch-process") {
      const body = await req.json() as { event_slug: string; event_id: string; upload_token?: string; files: unknown[] }

      if (!await checkUploadToken(body.event_slug, body.upload_token ?? null)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }

      const forwardBody = { event_slug: body.event_slug, event_id: body.event_id, files: body.files }
      const res = await fetch(`${EVENT_WALL_API_URL}/upload/batch-process`, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify(forwardBody),
      })
      if (!res.ok) return NextResponse.json({ error: await res.text() }, { status: res.status })
      return NextResponse.json(await res.json())
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (error) {
    console.error("Upload proxy error:", error)
    return NextResponse.json({ error: "Upload failed" }, { status: 500 })
  }
}
