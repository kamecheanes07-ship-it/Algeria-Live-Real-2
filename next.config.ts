import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The hosted preview serves the dev server from a proxied *.e2b.app origin.
  allowedDevOrigins: ["*.e2b.app"],
};

export default nextConfig;
