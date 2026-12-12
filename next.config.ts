import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // everything here is live shop data on a local network, nothing worth caching
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
