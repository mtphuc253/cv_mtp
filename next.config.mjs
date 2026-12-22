/** @type {import('next').NextConfig} */
const nextConfig = {
  // Dev-only badge; keep it clear of the sidebar's "Download CV" button.
  devIndicators: { position: "bottom-right" },
  async headers() {
    return [
      // The 3D office's model and textures (about 10 MB) never change under the same URL: office-data.js puts a
      // version in the query string (ASSET_VERSION), so a new bake or texture gets a new URL.
      { source: "/house/office/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // three.js's Draco decoder: only changes with a three.js upgrade
      { source: "/draco/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=31536000" }] },
    ];
  },
  async redirects() {
    return [
      // /cv is a short link to hand out; the portfolio itself lives at the root.
      { source: "/cv", destination: "/", permanent: false },
    ];
  },
};
export default nextConfig;
