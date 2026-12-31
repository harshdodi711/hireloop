import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone", // a small self-contained server for the Docker image
  cacheComponents: true,
  partialPrefetching: true,
  // Links from before the job page was split into real pages still open the right place.
  async redirects() {
    const tab = (value: string, page: string) => ({
      source: "/jobs/:id",
      has: [{ type: "query" as const, key: "tab", value }],
      destination: `/jobs/:id${page}`,
      permanent: false,
    });
    return [
      { source: "/analytics", destination: "/evaluations", permanent: false },
      { source: "/approvals", destination: "/", permanent: false },
      { source: "/jobs/:id/candidates", destination: "/jobs/:id", permanent: false },
      { source: "/jobs/:id/decision", destination: "/jobs/:id/shortlist", permanent: false },
      {
        source: "/jobs/:id",
        has: [{ type: "query" as const, key: "c", value: "(?<candidate>[0-9a-f-]{36})" }],
        destination: "/jobs/:id/candidates/:candidate",
        permanent: false,
      },
      tab("approvals", "/shortlist"),
      tab("details", "/criteria"),
      tab("costs", "/usage"),
      tab("activity", "/activity"),
    ];
  },
  experimental: {
    // Every page sits behind the client-side login gate, so Next can never render a page ahead of
    // time to check its instant navigation. Only check pages that opt in with `export const instant`.
    instantInsights: { validationLevel: "manual-warning" },
  },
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
