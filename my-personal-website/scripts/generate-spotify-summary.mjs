/**
 * Generates a pre-computed spotify_summary.json from all raw Spotify JSON files in GCS.
 * Run once after adding new Spotify data exports:
 *   node scripts/generate-spotify-summary.mjs
 */

import { readFileSync, writeFileSync } from "fs"
import { GoogleAuth } from "google-auth-library"

// Parse .env.local manually (no dotenv dependency needed)
function loadEnv() {
  try {
    const raw = readFileSync(".env.local", "utf8")
    for (const line of raw.split("\n")) {
      const eq = line.indexOf("=")
      if (eq === -1 || line.startsWith("#")) continue
      const key = line.slice(0, eq).trim()
      const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "")
      if (!process.env[key]) process.env[key] = val
    }
  } catch {
    // env already set via shell
  }
}

// ── processData logic (ported from music_utils.ts) ──────────────────────────

const HOUR_LABELS = [
  "12am","1am","2am","3am","4am","5am","6am","7am","8am","9am","10am","11am",
  "12pm","1pm","2pm","3pm","4pm","5pm","6pm","7pm","8pm","9pm","10pm","11pm",
]

function processData(tracks) {
  const artistPlays = {}
  const artistMs = {}
  const trackPlays = {}
  const yearMs = {}
  const hourMins = {}

  const filtered = tracks.filter(t => t.master_metadata_track_name && t.ms_played > 30000)

  let totalSkips = 0
  const skipsByHourMap = {}
  const artistSkipCounts = {}

  for (const t of tracks) {
    const isSkip = t.reason_end === "fwdbtn"
    const hour = parseInt(t.ts.slice(11, 13))
    const artist = t.master_metadata_album_artist_name
    if (isSkip) totalSkips++
    skipsByHourMap[hour] = (skipsByHourMap[hour] || 0) + (isSkip ? 1 : 0)
    if (artist) {
      if (!artistSkipCounts[artist]) artistSkipCounts[artist] = { skips: 0, total: 0 }
      artistSkipCounts[artist].total++
      if (isSkip) artistSkipCounts[artist].skips++
    }
  }

  const mostSkippedArtist =
    Object.entries(artistSkipCounts)
      .filter(([, s]) => s.total > 10)
      .sort((a, b) => b[1].skips / b[1].total - a[1].skips / a[1].total)[0]?.[0] || "None"

  for (const t of filtered) {
    const artist = t.master_metadata_album_artist_name
    const track = t.master_metadata_track_name
    const uri = t.spotify_track_uri || track
    const year = t.ts.slice(0, 4)
    const hour = parseInt(t.ts.slice(11, 13))
    if (artist) {
      artistPlays[artist] = (artistPlays[artist] || 0) + 1
      artistMs[artist] = (artistMs[artist] || 0) + t.ms_played
    }
    if (!trackPlays[uri]) trackPlays[uri] = { name: track, artist: artist || "Unknown", plays: 0 }
    trackPlays[uri].plays++
    yearMs[year] = (yearMs[year] || 0) + t.ms_played
    hourMins[hour] = (hourMins[hour] || 0) + Math.round(t.ms_played / 60000)
  }

  const topArtists = Object.entries(artistPlays)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, plays]) => ({
      name,
      plays,
      hours: Math.round((artistMs[name] || 0) / 3600000),
      spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(name)}/artists`,
      appleMusicUrl: `https://music.apple.com/us/search?term=${encodeURIComponent(name)}`,
    }))

  const MIN_CONCERT_HOURS = 1
  const concertArtists = Object.entries(artistMs)
    .filter(([, ms]) => ms > MIN_CONCERT_HOURS * 3600000)
    .sort((a, b) => b[1] - a[1])
    .map(([name, ms]) => ({ name, hours: Math.round(ms / 3600000) }))

  const topTracks = Object.entries(trackPlays)
    .sort((a, b) => b[1].plays - a[1].plays)
    .slice(0, 10)
    .map(([uri, { name, artist, plays }]) => ({ name, artist, plays, uri }))

  const yearlyData = Object.entries(yearMs)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, ms]) => ({ year, hours: Math.round(ms / 3600000) }))

  const hourlyData = HOUR_LABELS.map((hour, i) => ({ hour, mins: hourMins[i] || 0 }))
  const skipsByHour = HOUR_LABELS.map((hour, i) => ({ hour, skipCount: skipsByHourMap[i] || 0 }))

  const totalMs = filtered.reduce((sum, t) => sum + t.ms_played, 0)
  const years = [...new Set(filtered.map(t => t.ts.slice(0, 4)))]

  const { loyalArtists, allYears } = computeLoyalArtists(filtered)

  return {
    topArtists,
    concertArtists,
    topTracks,
    yearlyData,
    hourlyData,
    totalStats: {
      totalHours: Math.round(totalMs / 3600000),
      totalPlays: filtered.length,
      topArtist: topArtists[0]?.name || "—",
      topTrack: topTracks[0]?.name || "—",
      yearsActive: years.length,
    },
    monthlyObsessions: computeMonthlyObsessions(filtered),
    skipStats: { totalSkips, skipRate: Math.round((totalSkips / tracks.length) * 100), mostSkippedArtist },
    skipsByHour,
    loyalArtists,
    allYears,
  }
}

function computeLoyalArtists(tracks) {
  const filtered = tracks.filter(t => t.master_metadata_track_name && t.ms_played > 30000)
  const artistYearlyPlays = {}
  const artistTotalPlays = {}
  for (const t of filtered) {
    const artist = t.master_metadata_album_artist_name
    const year = t.ts.slice(0, 4)
    if (!artist) continue
    if (!artistYearlyPlays[artist]) artistYearlyPlays[artist] = {}
    artistYearlyPlays[artist][year] = (artistYearlyPlays[artist][year] || 0) + 1
    artistTotalPlays[artist] = (artistTotalPlays[artist] || 0) + 1
  }
  const allYears = [...new Set(filtered.map(t => t.ts.slice(0, 4)))].sort()
  const loyalArtists = Object.entries(artistYearlyPlays)
    .filter(([, yp]) => Object.values(yp).reduce((s, v) => s + v, 0) >= 1000)
    .map(([name, yearlyPlays]) => {
      const activeYears = Object.keys(yearlyPlays).sort()
      return { name, yearsActive: activeYears.length, firstYear: activeYears[0], lastYear: activeYears[activeYears.length - 1], yearlyPlays, totalPlays: artistTotalPlays[name] || 0 }
    })
    .sort((a, b) => b.yearsActive !== a.yearsActive ? b.yearsActive - a.yearsActive : b.totalPlays - a.totalPlays)
  return { loyalArtists, allYears }
}

function computeMonthlyObsessions(tracks) {
  const filtered = tracks.filter(t => t.master_metadata_track_name && t.ms_played > 30000)
  const monthlyArtistPlays = {}
  for (const t of filtered) {
    const artist = t.master_metadata_album_artist_name
    const month = t.ts.slice(0, 7)
    if (!artist) continue
    if (!monthlyArtistPlays[month]) monthlyArtistPlays[month] = {}
    monthlyArtistPlays[month][artist] = (monthlyArtistPlays[month][artist] || 0) + 1
  }
  return Object.entries(monthlyArtistPlays)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, ap]) => {
      const top = Object.entries(ap).sort(([, a], [, b]) => b - a)[0]
      return { month, artist: top[0], plays: top[1] }
    })
}

// Manual fixes for artists whose Deezer search hits the wrong profile: { "Spotify name": "Deezer search term" }
// A null value means "no photo" (the page falls back to initials).
const DEEZER_OVERRIDES = {
  "Q": null,
  "LIL DUSTY G": null,
  "Gustav Holst": null,
  "Yung Machine": null,
}

async function attachArtistImages(artists) {
  const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
  for (const a of artists) {
    if (a.name in DEEZER_OVERRIDES && DEEZER_OVERRIDES[a.name] === null) {
      a.image = null
      console.log(`  - ${a.name} → (no photo, override)`)
      continue
    }
    const term = DEEZER_OVERRIDES[a.name] ?? a.name
    try {
      let json
      for (let attempt = 0; attempt < 4; attempt++) {
        const res = await fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(term)}&limit=5`)
        json = await res.json()
        if (!json.error) break
        await new Promise(r => setTimeout(r, 2000))
      }
      const results = json.data ?? []
      const exact = results.find(r => norm(r.name) === norm(term))
      const match = exact ?? results[0]
      a.image = match?.picture_big ?? null
      console.log(`  ${exact ? "✓" : "?"} ${a.name} → ${match?.name ?? "NO MATCH"}`)
    } catch (e) {
      a.image = null
      console.log(`  ✗ ${a.name} (${e.message})`)
    }
    await new Promise(r => setTimeout(r, 120))
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  loadEnv()

  const credentials = JSON.parse(process.env.GCS_SERVICE_ACCOUNT_KEY)
  const bucketName = process.env.BUCKET_NAME

  if (!credentials || !bucketName) {
    console.error("Missing GCS_SERVICE_ACCOUNT_KEY or BUCKET_NAME in env")
    process.exit(1)
  }

  const auth = new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/devstorage.full_control"],
  })
  const client = await auth.getClient()
  const token = (await client.getAccessToken()).token

  // List all JSON files (excluding project_assets)
  const listRes = await fetch(
    `https://storage.googleapis.com/storage/v1/b/${bucketName}/o?fields=items(name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  const listData = await listRes.json()
  const fileNames = (listData.items ?? [])
    .map(i => i.name)
    .filter(n => n.endsWith(".json") && !n.startsWith("project_assets/"))

  console.log(`Found ${fileNames.length} Spotify JSON files. Downloading...`)

  const all = []
  for (const name of fileNames) {
    const res = await fetch(
      `https://storage.googleapis.com/storage/v1/b/${bucketName}/o/${encodeURIComponent(name)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    const entries = await res.json()
    all.push(...entries)
    process.stdout.write(`  ✓ ${name} (${entries.length} entries)\n`)
  }

  console.log(`\nTotal entries: ${all.length}. Processing...`)
  const { concertArtists, ...summary } = processData(all)
  console.log(`\nFetching Deezer images for ${concertArtists.length} artists ("?" = no exact name match, check it)...`)
  await attachArtistImages(concertArtists)
  writeFileSync("public/concert_artists.json", JSON.stringify(concertArtists))
  console.log(`✓ Written to public/concert_artists.json`)
  console.log(`Done. Top artist: ${summary.totalStats.topArtist}, ${summary.totalStats.totalPlays} plays across ${summary.totalStats.yearsActive} years.`)

  // Write to public/ so Next.js serves it as a static file
  const body = JSON.stringify(summary)
  const outPath = "public/spotify_summary.json"
  writeFileSync(outPath, body)
  const sizeKB = Math.round(Buffer.byteLength(body) / 1024)
  console.log(`\n✓ Written to ${outPath} (${sizeKB} KB) — commit this file to deploy.`)
}

main().catch(err => { console.error(err); process.exit(1) })
