// Settings for Next.js, the website framework.
/** @type {import('next').NextConfig} */
const nextConfig = {
    // Extra warnings in development so mistakes are caught early.
    reactStrictMode: true,
    // Our shared package (@rd/shared) is TypeScript source code, not compiled JavaScript.
    // This tells Next.js to compile it too; without it the website could not import it.
    transpilePackages: ['@rd/shared'],
};

export default nextConfig;