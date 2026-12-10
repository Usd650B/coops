import type { NextConfig } from "next";

const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return undefined;
  }
})();

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/demo", destination: "/contact-sales", permanent: true },
      // Scorecards moved into Documents.
      {
        source: "/app/:org/settings/scorecards",
        destination: "/app/:org/documents",
        permanent: true,
      },
      {
        source: "/app/:org/settings/scorecards/:id",
        destination: "/app/:org/documents/scorecards/:id",
        permanent: true,
      },
    ];
  },
  experimental: {
    // Reference documents (up to 4 MB) are uploaded through a server action.
    serverActions: { bodySizeLimit: "5mb" },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      ...(supabaseHost
        ? [
            {
              protocol: "https" as const,
              hostname: supabaseHost,
              pathname: "/storage/v1/object/public/**",
            },
          ]
        : []),
      { protocol: "https", hostname: "image.mux.com" },
      { protocol: "https", hostname: "*.cloudflarestream.com" },
    ],
  },
};

export default nextConfig;
