// ESLint settings for the website. ESLint reads our code and warns about likely mistakes.
import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { FlatCompat } from '@eslint/eslintrc';

// Helper so we can reuse Next.js's ready-made rules inside the new ESLint config format.
const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
    // Next.js's recommended rules, including performance and accessibility checks.
    ...compat.extends('next/core-web-vitals', 'next/typescript'),
    // Do not check generated or downloaded folders.
    { ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts'] },
];

export default config;