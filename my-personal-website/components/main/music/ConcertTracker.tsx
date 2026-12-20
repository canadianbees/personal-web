"use client"
import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { motion } from "motion/react"

interface ConcertArtist {
  name: string
  hours: number
  image: string | null
}

type Filter = "all" | "seen" | "not"

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "all" },
  { key: "seen", label: "seen" },
  { key: "not", label: "not seen" },
]

export default function ConcertTracker() {
  const [artists, setArtists] = useState<ConcertArtist[] | null>(null)
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState<Filter>("all")

  useEffect(() => {
    Promise.all([
      fetch("/concert_artists.json").then(r => r.json()),
      fetch("/concerts.json").then(r => r.json()),
    ])
      .then(([concertArtists, concerts]) => {
        setArtists(concertArtists ?? [])
        setSeen(new Set<string>(concerts.seen ?? []))
      })
      .catch(e => console.error("Failed to load concert tracker data", e))
  }, [])

  if (!artists) {
    return (
      <div className="min-h-screen flex items-center justify-center font-mono">
        <motion.div
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className="text-yellow-300 text-sm"
        >
          loading artists...
        </motion.div>
      </div>
    )
  }

  const seenCount = artists.filter(a => seen.has(a.name)).length
  const visible = artists
    .map((a, i) => ({ ...a, rank: i + 1 }))
    .filter(a => filter === "all" || (filter === "seen") === seen.has(a.name))

  return (
    <div className="min-h-screen w-full font-mono py-16 px-4 md:px-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/#music" className="text-white/40 text-xs hover:text-yellow-300 transition-colors">
          &larr; back to music
        </Link>

        <div className="flex items-end justify-between flex-wrap gap-3 mt-6 mb-4">
          <div>
            <p className="text-white/30 text-xs uppercase tracking-[0.3em] mb-2">concert tracker</p>
            <h1 className="text-4xl md:text-6xl font-bold text-yellow-300">artists i&apos;ve seen live</h1>
            <p className="text-white/40 text-sm mt-2">{artists.length} artists with over 1 hour of listening, ranked by time</p>
          </div>
          <div className="text-right">
            <span className="text-yellow-300 text-3xl font-bold">{seenCount} / {artists.length}</span>
            <span className="text-white/30 text-xs ml-2">seen live</span>
          </div>
        </div>

        <div className="h-1 bg-white/5 rounded-full overflow-hidden mb-6">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(seenCount / Math.max(artists.length, 1)) * 100}%` }}
            transition={{ duration: 0.6 }}
            className="h-full bg-yellow-300 rounded-full"
          />
        </div>

        <div className="flex gap-2 mb-8">
          {FILTERS.map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                filter === f.key
                  ? "bg-yellow-300/10 border-yellow-300/20 text-yellow-300"
                  : "border-white/10 text-white/50 hover:text-white/80"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-x-3 gap-y-6">
          {visible.map(a => {
            const isSeen = seen.has(a.name)
            return (
              <div key={a.name} className="text-center">
                <div
                  className={`relative aspect-square rounded-full overflow-hidden mb-2 border-2 transition-all ${
                    isSeen ? "border-yellow-300" : "border-transparent grayscale opacity-40"
                  }`}
                >
                  {a.image ? (
                    <Image
                      src={a.image}
                      alt={a.name}
                      fill
                      unoptimized
                      sizes="(min-width: 1024px) 12vw, (min-width: 768px) 16vw, 30vw"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-white/10 flex items-center justify-center text-white/60 text-lg">
                      {a.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>
                <p className={`text-xs truncate ${isSeen ? "text-white" : "text-white/40"}`}>{a.name}</p>
                <p className="text-[10px] text-white/20 mt-0.5">#{a.rank} · {a.hours}h</p>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
