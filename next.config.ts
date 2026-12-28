import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Image autonome minimale pour le Dockerfile (cf. ADR-0002).
  output: 'standalone',
  // Évite que Next remonte jusqu'à un lockfile parent (poste à plusieurs projets).
  outputFileTracingRoot: process.cwd(),
  reactStrictMode: true,
  poweredByHeader: false,
}

export default nextConfig
