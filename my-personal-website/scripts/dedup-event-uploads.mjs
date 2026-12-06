/**
 * Finds and removes duplicate uploads from event(s) in Supabase + GCS.
 * Duplicates are defined as uploads with the same (size_kb, width, height) in the same event.
 * The oldest upload in each group is kept; the rest are deleted.
 *
 * Usage (run from my-personal-website/):
 *   node scripts/dedup-event-uploads.mjs                   # dry run — all demo events
 *   node scripts/dedup-event-uploads.mjs --slug demo        # dry run — specific event slug
 *   node scripts/dedup-event-uploads.mjs --delete           # live delete — all demo events
 *   node scripts/dedup-event-uploads.mjs --delete --slug demo
 *   node scripts/dedup-event-uploads.mjs --delete --all     # all events, not just demo
 */

import { readFileSync } from "fs"
import { GoogleAuth } from "google-auth-library"

// ── env ──────────────────────────────────────────────────────────────────────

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
    // fall through — env vars may already be set
  }
}

loadEnv()

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY
const GCS_SERVICE_ACCOUNT_KEY = process.env.GCS_SERVICE_ACCOUNT_KEY
const GCS_EVENT_BUCKET = process.env.GCS_EVENT_BUCKET

for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_SERVICE_KEY, GCS_SERVICE_ACCOUNT_KEY, GCS_EVENT_BUCKET })) {
  if (!v) { console.error(`Missing env var: ${k}`); process.exit(1) }
}

// ── args ─────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2)
const DRY_RUN = !args.includes("--delete")
const ALL_EVENTS = args.includes("--all")
const slugIdx = args.indexOf("--slug")
const TARGET_SLUG = slugIdx !== -1 ? args[slugIdx + 1] : null

// ── supabase helpers ──────────────────────────────────────────────────────────

function sbHeaders() {
  return {
    "apikey": SUPABASE_SERVICE_KEY,
    "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}`,
    "Content-Type": "application/json",
  }
}

async function sbGet(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: sbHeaders() })
  if (!res.ok) throw new Error(`Supabase GET ${path} → ${res.status}: ${await res.text()}`)
  return res.json()
}

async function sbDelete(table, ids) {
  // Supabase REST: DELETE with id=in.(a,b,c)
  const filter = `id=in.(${ids.join(",")})`
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...sbHeaders(), "Prefer": "return=representation" },
  })
  if (!res.ok) throw new Error(`Supabase DELETE ${table} → ${res.status}: ${await res.text()}`)
  return res.json()
}

// ── gcs helpers ───────────────────────────────────────────────────────────────

let _gcsToken = null
async function getGCSToken() {
  if (_gcsToken) return _gcsToken
  const credentials = JSON.parse(GCS_SERVICE_ACCOUNT_KEY)
  const auth = new GoogleAuth({ credentials, scopes: ["https://www.googleapis.com/auth/devstorage.full_control"] })
  const client = await auth.getClient()
  const { token } = await client.getAccessToken()
  _gcsToken = token
  return token
}

async function deleteGCSFile(objectPath) {
  const token = await getGCSToken()
  const url = `https://storage.googleapis.com/storage/v1/b/${GCS_EVENT_BUCKET}/o/${encodeURIComponent(objectPath)}`
  const res = await fetch(url, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } })
  // 404 = already gone, treat as success
  if (!res.ok && res.status !== 404) {
    throw new Error(`GCS DELETE ${objectPath} → ${res.status}`)
  }
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log(DRY_RUN ? "🔍  DRY RUN — no changes will be made" : "🗑️   LIVE DELETE MODE")
  console.log()

  // 1. Fetch target events
  const eventsParams = new URLSearchParams({ select: "id,slug,name,is_demo" })
  if (TARGET_SLUG) {
    eventsParams.set("slug", `eq.${TARGET_SLUG}`)
  } else if (!ALL_EVENTS) {
    eventsParams.set("is_demo", "eq.true")
  }

  const events = await sbGet(`events?${eventsParams}`)
  if (!events.length) {
    console.log("No matching events found.")
    return
  }

  console.log(`Found ${events.length} event(s):`)
  for (const e of events) console.log(`  • ${e.slug} (${e.name})${e.is_demo ? " [demo]" : ""}`)
  console.log()

  let totalGroups = 0
  let totalDupeUploads = 0
  let totalGCSFiles = 0
  let totalFailures = 0

  for (const event of events) {
    console.log(`── ${event.slug} ─────────────────────────────`)

    // 2. Fetch all uploads for this event that have dimension data
    const uploadsParams = new URLSearchParams({
      select: "id,thumb_url,full_url,preview_url,size_kb,width,height,uploaded_at",
      event_id: `eq.${event.id}`,
      size_kb: "not.is.null",
      width: "not.is.null",
      height: "not.is.null",
      order: "uploaded_at.asc",
    })
    const uploads = await sbGet(`uploads?${uploadsParams}`)

    // 3. Group by (size_kb, width, height)
    const groups = new Map()
    for (const u of uploads) {
      const key = `${u.size_kb}|${u.width}|${u.height}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(u)
    }

    // 4. Find groups with more than one upload
    const dupeGroups = [...groups.values()].filter(g => g.length > 1)

    if (!dupeGroups.length) {
      console.log("  No duplicates found.\n")
      continue
    }

    console.log(`  ${dupeGroups.length} duplicate group(s) found:\n`)

    const toDelete = []

    for (const [i, group] of dupeGroups.entries()) {
      // Already sorted by uploaded_at asc — first entry is the oldest (keep it)
      const [keep, ...dupes] = group
      totalGroups++

      console.log(`  Group ${i + 1}: ${group.length} uploads · ${keep.width}×${keep.height} · ${keep.size_kb} KB`)
      console.log(`    keep:   ${keep.id} (${keep.uploaded_at.slice(0, 10)})`)
      for (const d of dupes) {
        console.log(`    delete: ${d.id} (${d.uploaded_at.slice(0, 10)})`)
        totalDupeUploads++
        toDelete.push(d)
      }
    }

    console.log()

    if (DRY_RUN || !toDelete.length) continue

    // 5. Delete GCS files for each dupe
    const gcsResults = await Promise.allSettled(
      toDelete.flatMap(u =>
        [u.full_url, u.thumb_url, u.preview_url]
          .filter(Boolean)
          .map(async path => {
            await deleteGCSFile(path)
            totalGCSFiles++
            return path
          })
      )
    )

    for (const r of gcsResults) {
      if (r.status === "rejected") {
        console.error(`  ✗ GCS: ${r.reason.message}`)
        totalFailures++
      }
    }

    // 6. Delete Supabase rows
    try {
      await sbDelete("uploads", toDelete.map(u => u.id))
      console.log(`  ✓ Deleted ${toDelete.length} upload row(s) from Supabase`)
    } catch (e) {
      console.error(`  ✗ Supabase delete failed: ${e.message}`)
      totalFailures++
    }

    console.log()
  }

  // 7. Summary
  console.log("── Summary ──────────────────────────────────")
  console.log(`  Duplicate groups:   ${totalGroups}`)
  console.log(`  Uploads to remove:  ${totalDupeUploads}`)
  if (!DRY_RUN) {
    console.log(`  GCS files deleted:  ${totalGCSFiles}`)
    console.log(`  Failures:           ${totalFailures}`)
  } else {
    console.log()
    console.log("  Run with --delete to apply these changes.")
  }
}

main().catch(e => { console.error(e); process.exit(1) })
