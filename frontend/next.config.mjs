import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const apiUrl = new URL(
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000",
);
const apiPath = apiUrl.pathname.replace(/\/$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
      {
        protocol: apiUrl.protocol.slice(0, -1),
        hostname: apiUrl.hostname,
        ...(apiUrl.port ? { port: apiUrl.port } : {}),
        pathname: `${apiPath}/uploads/**`,
      },
    ],
  },
  // @shadergradient/react only declares an "import" export condition, which
  // Next 14's webpack cannot resolve. Point it at the ESM build directly.
  transpilePackages: ["@shadergradient/react"],
  webpack: (config) => {
    config.resolve.alias["@shadergradient/react"] = path.join(
      root,
      "node_modules/@shadergradient/react/dist/index.mjs",
    );
    return config;
  },
};

export default nextConfig;
