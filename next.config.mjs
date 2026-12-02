/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  experimental: {
    serverComponentsExternalPackages: [
      'better-sqlite3',
      'sharp',
      'bcryptjs',
      '@tus/server',
      '@tus/file-store',
      'file-type',
      'node-cron'
    ],
  },
};

export default nextConfig;
