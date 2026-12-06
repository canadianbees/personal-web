"use client"
import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "motion/react"

interface NowPlayingTrack {
  artist_name: string
  track_name: string
  release_name?: string
  additional_info?: {
    release_mbid?: string
  }
}

interface RecentListen {
  listenedAt: number
  track: string
  artist: string
  release: string | null
  spotifyId: string | null
}

function timeAgo(ts: number) {
  const diff = Math.floor(Date.now() / 1000) - ts
  if (diff < 60) return "just now"
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export default function NowPlaying({ className }: { className?: string }) {
  const [nowPlaying, setNowPlaying] = useState<NowPlayingTrack | null>(null)
  const [recents, setRecents] = useState<RecentListen[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const refresh = () =>
      fetch("/api/listenbrainz")
        .then(r => r.json())
        .then(d => {
          setNowPlaying(d.nowPlaying)
          setRecents(d.recentListens)
        })
        .catch(console.error)
        .finally(() => setLoading(false))

    refresh()
    const id = setInterval(refresh, 30_000)
    return () => clearInterval(id)
  }, [])

  if (loading) return null

  const releaseMbid = nowPlaying?.additional_info?.release_mbid
  const coverUrl = releaseMbid
    ? `https://coverartarchive.org/release/${releaseMbid}/front`
    : null

  return (
    <div className={`bg-white/5 border border-white/10 rounded-2xl p-5 backdrop-blur-lg grid grid-cols-1 sm:grid-cols-2 gap-5${className ? ` ${className}` : ""}`}>
      {/* Now playing */}
      <div className="flex flex-col">
        <p className="text-white/30 text-xs uppercase tracking-[0.3em] mb-3 text-center">currently listening to</p>
        <AnimatePresence mode="wait">
          {nowPlaying ? (
            <motion.div
              key="playing"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center gap-3 flex-1"
            >
              {coverUrl && (
                <img
                  src={coverUrl}
                  alt={nowPlaying.release_name ?? "album art"}
                  className="w-72 h-72 rounded-xl object-cover border border-white/10"
                />
              )}
              <div className="text-center min-w-0 w-full">
                <p className="text-white font-semibold text-sm truncate">{nowPlaying.track_name}</p>
                <p className="text-white/50 text-xs truncate mt-0.5">{nowPlaying.artist_name}</p>
                {nowPlaying.release_name && (
                  <p className="text-white/30 text-[10px] truncate mt-0.5">{nowPlaying.release_name}</p>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.p
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-white/20 text-xs text-center flex-1 flex items-center justify-center"
            >
              not currently listening to anything
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* Recent listens */}
      <div>
        <p className="text-white/30 text-xs uppercase tracking-[0.3em] mb-3">recent listens</p>
        <div className="flex flex-col gap-0.5">
          {recents.slice(0, 7).map((l, i) => (
            <motion.div
              key={`${l.listenedAt}-${i}`}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.03 }}
              className="flex items-center justify-between gap-3 px-2 py-1.5 rounded-lg hover:bg-white/5 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-white/20 text-xs w-4 shrink-0 text-right">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-white text-xs truncate">{l.track}</p>
                  <p className="text-white/40 text-[10px] truncate">{l.artist}</p>
                </div>
              </div>
              <span className="text-white/20 text-[10px] shrink-0">{timeAgo(l.listenedAt)}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  )
}
