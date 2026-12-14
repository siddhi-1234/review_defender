/* It is the outer wrapper of every page. It sets the browser tab 
title and loads the global styles. */

import type { Metadata } from 'next';
import './globals.css'; // loads Tailwind and our colours for every page

// Text shown in the browser tab and used by search engines.
export const metadata: Metadata = {
    title: 'Review Defender',
    description: 'Get more Google reviews, reply faster and report fake reviews.',
};

// The outer frame of every page on the website. "children" is the page being shown inside it.
export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body>{children}</body>
        </html>
    );
}