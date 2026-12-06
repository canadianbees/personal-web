import { withNextVideo } from "next-video/process";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    qualities: [75, 90],
    localPatterns: [
      {
        pathname: "/api/gallery-file/**",
      },
      {
        pathname: "/**",
      },
    ],
  },
};

const config = withNextVideo(nextConfig);

// next-video adds a "*.json" Turbopack rule that intercepts ALL JSON files,
// including node_modules/next/package.json. Turbopack then reads Next.js's
// version as "0.0.0" and panics in get_next_server_import_map on every HMR
// cycle, causing an infinite page-refresh loop. The *.mp4 rule is fine; *.json
// is way too broad and must be removed.
if (config.turbopack?.rules) {
  delete (config.turbopack.rules as Record<string, unknown>)["*.json"];
}

export default config;
