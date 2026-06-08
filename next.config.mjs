/** @type {import('next').NextConfig} */
const nextConfig = {
  // node:sqlite is a Node built-in; keep it external so the bundler never tries to pack it.
  serverExternalPackages: ["node:sqlite"],
};

export default nextConfig;
