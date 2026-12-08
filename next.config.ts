import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Receipt uploads (up to 5 MB) arrive as FormData in a Server Action; the default limit is 1 MB.
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
