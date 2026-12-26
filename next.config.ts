import type { NextConfig } from "next";

const root = process.cwd();

const nextConfig: NextConfig = {
  // Parent folders hold other projects with their own lockfiles; pin the root here.
  turbopack: { root },
  outputFileTracingRoot: root,
};

export default nextConfig;
