import { motion } from 'motion/react'
import Link from 'next/link'
import { ProcessedData } from '../utils/types'

const Header = ({ startYear, endYear, data }: { startYear: string, endYear: string, data: ProcessedData }) => {
    return (
        <motion.div
            initial={{ opacity: 0, y: -20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-12"
        >
            <p className="text-white/30 text-xs uppercase tracking-[0.3em] mb-2">
                {startYear} — {endYear}
            </p>
            <h2 className="text-4xl md:text-6xl font-bold text-yellow-300">my listening history</h2>
            <p className="text-white/40 text-sm mt-2">
                {data.totalStats.totalPlays.toLocaleString()} streams across {data.totalStats.yearsActive} years
            </p>
            <Link
                href="/concerts"
                className="inline-block mt-10 px-4 py-1.5 rounded-full bg-yellow-300/10 border border-yellow-300/20 text-yellow-300 text-sm hover:bg-yellow-300/20 transition-all"
            >
                artists i&apos;ve seen live &rarr;
            </Link>
        </motion.div>
    )
}

export default Header
