import { NextResponse } from "next/server"
import { CACHE_NO_STORE } from "@/lib/cache"

const USERNAME = "funkyrhino"
const BASE = "https://api.listenbrainz.org/1"

export async function GET() {
  try {
    const [nowRes, recentsRes] = await Promise.all([
      fetch(`${BASE}/user/${USERNAME}/playing-now`, { cache: "no-store" }),
      fetch(`${BASE}/user/${USERNAME}/listens?count=20`, { cache: "no-store" }),
    ])

    const [nowData, recentsData] = await Promise.all([
      nowRes.json(),
      recentsRes.json(),
    ])

    const nowPlaying = nowData?.payload?.listens?.[0]?.track_metadata ?? null
    const recentListens = (recentsData?.payload?.listens ?? []).map((l: {
      listened_at: number
      track_metadata: {
        artist_name: string
        track_name: string
        release_name?: string
        additional_info?: { spotify_id?: string }
      }
    }) => ({
      listenedAt: l.listened_at,
      track: l.track_metadata.track_name,
      artist: l.track_metadata.artist_name,
      release: l.track_metadata.release_name ?? null,
      spotifyId: l.track_metadata.additional_info?.spotify_id ?? null,
    }))

    return NextResponse.json(
      { nowPlaying, recentListens },
      { headers: { "Cache-Control": CACHE_NO_STORE } },
    )
  } catch (e) {
    console.error("ListenBrainz error", e)
    return NextResponse.json({ nowPlaying: null, recentListens: [] }, { status: 500 })
  }
}
