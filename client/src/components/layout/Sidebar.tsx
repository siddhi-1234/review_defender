/* It draws the dark sidebar (a scrolling top bar on phones) and 
highlights the page you are on. The soon items are greyed out.
Why we need it: It is the main navigation of the dashboard. */

'use client'; // runs in the browser, because it must know which page is open and remember if the menu is open

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';
import { NAV_ITEMS } from './nav';

// The dashboard menu.
// Laptop: a dark column on the left, always visible.
// Phone: a dark top bar with the name and a hamburger button; tapping it opens or closes the menu.
export function Sidebar() {
    // The address of the page that is open now, for example "/dashboard/reviews".
    const pathname = usePathname();
    // Is the phone menu open? It starts closed.
    const [open, setOpen] = useState(false);

    // When the page changes (the user tapped a link), close the phone menu again.
    useEffect(() => {
        setOpen(false);
    }, [pathname]);

    // While the menu is open, pressing the Escape key closes it.
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        // Clean up: stop listening when the menu closes.
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    return (
        // On phones the bar sticks to the top while scrolling; on laptops it is a normal column.
        <nav aria-label="Main" className="sticky top-0 z-20 bg-ink md:static md:p-4">
            {/* Top bar for phones only: product name on the left, hamburger button on the right. */}
            <div className="flex items-center justify-between px-4 py-2 md:hidden">
                <span className="text-base font-semibold text-white">Review Defender</span>
                <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    aria-label={open ? 'Close menu' : 'Open menu'}
                    aria-expanded={open}
                    aria-controls="main-menu"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md text-white hover:bg-white/10"
                >
                    {/* Icon: three lines when closed, an X when open. */}
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
                    </svg>
                </button>
            </div>

            {/* The product name for laptops; hidden on phones because the top bar already shows it. */}
            <div className="hidden px-3 pb-4 pt-2 text-lg font-semibold text-white md:block">
                Review Defender
            </div>

            {/* The menu list. On phones it is hidden until opened; on laptops it is always shown. */}
            <div id="main-menu" className={cn('flex-col gap-1 px-2 pb-3 md:flex md:p-0', open ? 'flex' : 'hidden')}>
                {NAV_ITEMS.map((item) => {
                    // Is this the page we are on? Overview must match exactly, otherwise it would
                    // light up on every dashboard page (they all start with /dashboard).
                    const active = item.href === '/dashboard' ? pathname === item.href : pathname.startsWith(item.href);
                    // Later features are shown greyed out and cannot be clicked.
                    if (item.soon) {
                        return (
                            <span
                                key={item.href}
                                aria-disabled="true"
                                className="flex items-center justify-between whitespace-nowrap rounded-md px-3 py-2 text-sm text-white/40"
                            >
                                {item.label}
                                <span className="ml-2 text-xs">Soon</span>
                            </span>
                        );
                    }
                    // A normal link. The open page gets a lighter background (and a gold edge on laptops).
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                                'whitespace-nowrap rounded-md px-3 py-2 text-sm text-white/80 hover:bg-white/10',
                                active && 'bg-white/10 font-medium text-white md:border-l-2 md:border-star',
                            )}
                        >
                            {item.label}
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}