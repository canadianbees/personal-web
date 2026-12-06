import { NextResponse } from "next/server"
import { GoogleAuth } from "google-auth-library"
import { CACHE_PRIVATE_1D } from "@/lib/cache"

export async function GET() {
  try {
    const credentials = JSON.parse(process.env.GCS_SERVICE_ACCOUNT_KEY!)
    const bucketName = process.env.BUCKET_NAME!

    const auth = new GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/devstorage.read_only"],
    })
    const client = await auth.getClient()
    const token = (await client.getAccessToken()).token!

    const res = await fetch(
      `https://storage.googleapis.com/storage/v1/b/${bucketName}/o/${encodeURIComponent("project_assets/spotify_summary.json")}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
    )

    if (!res.ok) {
      return NextResponse.json({ error: "Summary not found — run generate-spotify-summary.mjs first" }, { status: 404 })
    }

    const data = await res.json()
    return NextResponse.json(data, { headers: { "Cache-Control": CACHE_PRIVATE_1D } })
  } catch (e) {
    console.error("spotify_summary error:", e)
    return NextResponse.json({ error: "Failed to load summary" }, { status: 500 })
  }
}
