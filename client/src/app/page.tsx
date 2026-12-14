/* A simple home page with a title, one sentence and an 
"Open dashboard" button.
Why we need it: It is a temporary landing page until 
we build the marketing site. */

import Link from 'next/link';

// The home page (address "/"). It is only a simple start page for now; the real marketing site comes later.
export default function Home() {
    return (
        <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6">
            <h1 className="text-3xl font-semibold">Review Defender</h1>
            <p className="text-ink-soft">
                Ask every customer for a Google review, reply to reviews quickly, and report the fake ones.
            </p>
            <div>
                {/* A link that opens the dashboard. */}
                <Link
                    href="/dashboard"
                    className="inline-flex min-h-10 items-center rounded-md bg-harbor px-4 text-sm font-medium text-white hover:bg-harbor-dark"
                >
                    Open dashboard
                </Link>
            </div>
        </main>
    );
}