/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone", // imagen Docker mínima para Cloud Run
  reactStrictMode: true,
  experimental: {
    // La carga masiva envía el .md (hasta ~2 MB) por server action; el default es 1 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
};
export default nextConfig;
