import ConcertTracker from "@/components/main/music/ConcertTracker"

export const metadata = {
  title: "Concert tracker — Celina Alzenor",
  description: "My most-listened artists, ranked by listening time, and which ones I've seen live.",
}

export default function ConcertsRoute() {
  return (
    <main className="min-h-screen w-screen">
      <ConcertTracker />
    </main>
  )
}
