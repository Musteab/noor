/** @type {import('next').NextConfig} */
// NOOR_STATIC_EXPORT=1 writes a static site to out/ for Amplify Hosting (every route is static).
const staticExport = process.env.NOOR_STATIC_EXPORT === "1";
const nextConfig = {
  reactStrictMode: true,
  ...(staticExport ? { output: "export", trailingSlash: true } : {}),
  allowedDevOrigins: ["*.local", "192.168.*.*", "10.*.*.*"],
};
export default nextConfig;
