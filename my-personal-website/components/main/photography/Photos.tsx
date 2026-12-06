"use client"
import { useState, useEffect, useRef, useCallback } from "react"
import { motion, AnimatePresence } from "motion/react"

interface PhotoItem {
  id: string
  url: string
  title: string
  subtitle: string
}

export default function PhotoGallery({ initialItems = [] }: { initialItems?: PhotoItem[] }) {
  const [items, setItems] = useState<PhotoItem[]>(initialItems)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(initialItems.length === 0)
  const [shouldLoad, setShouldLoad] = useState(false)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const sectionRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const targetScrollRef = useRef(0)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setShouldLoad(true); observer.disconnect() } },
      { threshold: 0.1 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!shouldLoad) return
    fetch("/api/gallery")
      .then(r => r.json())
      .then(data => {
        const arr = [...data.images]
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]]
        }
        setItems(arr)
      })
      .catch(e => console.error("Failed to load gallery images", e))
      .finally(() => setLoading(false))
  }, [shouldLoad])

  const updateScrollButtons = useCallback(() => {
    const el = trackRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 4)
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4)
  }, [])

  useEffect(() => {
    const el = trackRef.current
    if (!el) return

    const onScroll = () => updateScrollButtons()
    targetScrollRef.current = el.scrollLeft

    const animate = () => {
      const diff = targetScrollRef.current - el.scrollLeft
      if (Math.abs(diff) < 0.5) {
        el.scrollLeft = targetScrollRef.current
        rafRef.current = null
        return
      }
      el.scrollLeft += diff * 0.1
      rafRef.current = requestAnimationFrame(animate)
    }

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.preventDefault()
      targetScrollRef.current = Math.max(
        0,
        Math.min(el.scrollWidth - el.clientWidth, targetScrollRef.current + e.deltaY * 1.5)
      )
      if (!rafRef.current) rafRef.current = requestAnimationFrame(animate)
    }

    el.addEventListener("scroll", onScroll, { passive: true })
    el.addEventListener("wheel", onWheel, { passive: false })
    const t = setTimeout(updateScrollButtons, 100)

    return () => {
      el.removeEventListener("scroll", onScroll)
      el.removeEventListener("wheel", onWheel)
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null }
      clearTimeout(t)
    }
  // re-run after items load so trackRef is guaranteed populated
  }, [loading, items, updateScrollButtons])

  const scroll = useCallback((dir: "left" | "right") => {
    const el = trackRef.current
    if (!el) return
    el.scrollBy({ left: dir === "right" ? el.clientWidth * 0.75 : -el.clientWidth * 0.75, behavior: "smooth" })
  }, [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (selectedId) return
      if (e.key === "ArrowLeft") scroll("left")
      if (e.key === "ArrowRight") scroll("right")
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [selectedId, scroll])

  const selectedItem = items.find(item => item.id === selectedId)

  return (
    <div ref={sectionRef} className="flex flex-col gap-10 w-full min-h-screen font-mono py-20">
      <h2 className="text-4xl md:text-[60px] font-bold text-yellow-300 font-mono py-10 text-center">
        photography
      </h2>

      {loading ? (
        <div className="flex items-center justify-center h-96 text-yellow-300 text-sm">
          scanning images...
        </div>
      ) : (
        <div className="relative w-full">
          {/* Fade edges */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-8 md:w-24 z-10 bg-gradient-to-r from-black to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 md:w-24 z-10 bg-gradient-to-l from-black to-transparent" />

          {/* Arrows sit above fades */}
          <button
            onClick={() => scroll("left")}
            disabled={!canScrollLeft}
            aria-label="Previous photos"
            className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/80 border border-white/20 text-white text-2xl flex items-center justify-center hover:bg-black hover:border-white/40 transition-all disabled:opacity-0 disabled:pointer-events-none"
          >
            ‹
          </button>

          <div
            ref={trackRef}
            className="flex gap-4 overflow-x-auto [&::-webkit-scrollbar]:hidden pl-2 pr-2 md:pl-4 md:pr-4"
            style={{ scrollbarWidth: "none" } as React.CSSProperties}
          >
              {items.map(item => (
                  <motion.div
                    key={item.id}
                    layoutId={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className="relative flex-none cursor-pointer group rounded-xl overflow-hidden border border-white/10 bg-white/5"
                    whileHover={{ y: -4 }}
                    transition={{ type: "spring", stiffness: 300, damping: 25 }}
                  >
                    <img
                      src={item.url}
                      alt={item.title}
                      className="h-64 md:h-80 w-auto object-cover block"
                    />
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-4">
                      <p className="text-white font-bold text-xs truncate">{item.title}</p>
                    </div>
                  </motion.div>
              ))}
            </div>

          <button
            onClick={() => scroll("right")}
            disabled={!canScrollRight}
            aria-label="Next photos"
            className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/80 border border-white/20 text-white text-2xl flex items-center justify-center hover:bg-black hover:border-white/40 transition-all disabled:opacity-0 disabled:pointer-events-none"
          >
            ›
          </button>
        </div>
      )}

      <AnimatePresence>
        {selectedId && selectedItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-10">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedId(null)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              layoutId={selectedId}
              className="relative max-w-4xl w-full bg-[#121212] border border-white/10 rounded-3xl overflow-hidden shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex flex-col md:flex-row">
                <div className="w-full md:w-2/3 bg-black flex items-center justify-center p-2">
                  <img
                    src={selectedItem.url}
                    alt={selectedItem.title}
                    className="max-h-[45vh] md:max-h-[70vh] w-auto object-contain rounded-2xl"
                  />
                </div>
                <div className="w-full md:w-1/3 p-4 md:p-8 flex flex-col justify-center">
                  <h2 className="text-xl font-bold text-white mb-2 tracking-tight">{selectedItem.title}</h2>
                  <p className="text-white/40 uppercase tracking-widest text-[10px] mb-6">{selectedItem.subtitle}</p>
                  <button
                    onClick={() => setSelectedId(null)}
                    className="mt-auto px-6 py-2 border border-white/20 text-white/60 hover:text-white hover:border-white transition-colors rounded-full text-xs"
                  >
                    CLOSE
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
