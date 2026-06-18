import type { NextConfig } from "next";

// DEMO: exportación estática para GitHub Pages.
// basePath se setea automáticamente al nombre del repo en el workflow de deploy
// (GitHub Pages de proyecto sirve en https://<usuario>.github.io/<repo>/).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  basePath,
};

export default nextConfig;
