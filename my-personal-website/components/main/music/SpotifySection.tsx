"use client"
import { useState, useEffect, useRef } from "react"
import { motion } from "motion/react"
import { ProcessedData } from "../utils/types"
import StatCards from "./StatCard"
import Header from "./Header"
import Charts from "./Charts"
import ArtistBar from "./ArtistBar"
import TrackRow from "./TrackRow"
import ArtistTrackButton from "./ArtistTrackButton"
import ObsessionTracker from "./ObsessionTracker"
import MostLoyalArtist from "./MostLoyalArtist"
import NowPlaying from "./NowPlaying"

export default function SpotifySection() {
  const [data, setData] = useState<ProcessedData | null>(null)
  const [loading, setLoading] = useState(true)
  const [shouldLoad, setShouldLoad] = useState(false)
  const [activeTab, setActiveTab] = useState<"artists" | "tracks">("artists")
  const [currentlyPlayingId, setCurrentlyPlayingId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // Only start fetching when this section scrolls into view
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoad(true)
          observer.disconnect()
        }
      },
      { threshold: 0.1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!shouldLoad) return
    fetch("/spotify_summary.json")
      .then(r => r.json())
      .then(setData)
      .catch(e => console.error("Failed to load Spotify summary", e))
      .finally(() => setLoading(false))
  }, [shouldLoad])

  // Placeholder shown before section enters viewport (avoids fetching off-screen)
  if (!shouldLoad || loading) {
    return (
      <div ref={containerRef} className="min-h-screen w-full flex items-center justify-center font-mono">
        {(shouldLoad && loading) && (
          <motion.div
            animate={{ opacity: [0.3, 1, 0.3] }}
            transition={{ duration: 1.5, repeat: Infinity }}
            className="text-yellow-300 text-sm"
          >
            loading listening history...
          </motion.div>
        )}
      </div>
    )
  }

  if (!data) return null

  const maxPlays = data.topArtists[0]?.plays || 1
  const peakHour = data.hourlyData.reduce((max, h) => (h.mins > max.mins ? h : max), data.hourlyData[0])
  const startYear = data.yearlyData[0]?.year || ""
  const endYear = data.yearlyData[data.yearlyData.length - 1]?.year || ""

  return (
    <div ref={containerRef} className="min-h-screen w-full font-mono py-20 px-4 md:px-10">
      <Header startYear={startYear} endYear={endYear} data={data} />
      <StatCards data={data} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full mx-auto max-w-6xl">
        <div className="row-span-2 bg-white/5 border border-white/10 rounded-2xl p-5 backdrop-blur-lg h-auto lg:h-129">
          <ArtistTrackButton activeTab={activeTab} setActiveTab={setActiveTab} />
          {activeTab === "artists" ? (
            <div className=" gap-3">
              {data.topArtists.map((a, i) => (
                <ArtistBar key={a.name} {...a} max={maxPlays} index={i} spotifyUrl={a.spotifyUrl} appleMusicUrl={a.appleMusicUrl} />
              ))}
            </div>
          ) : (
            <div className="">
              {data.topTracks.map((t, i) => (
                <TrackRow
                  key={t.name}
                  {...t}
                  index={i}
                  currentlyPlayingId={currentlyPlayingId}
                  onPlay={setCurrentlyPlayingId}
                />
              ))}
            </div>
          )}
        </div>
        <Charts className="hidden sm:flex row-span-2" data={data} peakHour={peakHour} />
        <NowPlaying className="lg:col-span-2" />
        <ObsessionTracker className="lg:col-span-2" monthlyObsessions={data.monthlyObsessions} />
      </div>
      <MostLoyalArtist loyalArtists={data.loyalArtists} allYears={data.allYears} />
    </div>
  )
}
