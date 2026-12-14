/* It is the Overview page with four empty number 
cards and a "nothing to show yet" box. */

import { EmptyState } from '@/components/ui/EmptyState';

// The four headline numbers at the top of the Overview page. Real values come in a later milestone.
const KPIS = ['Average rating', 'New reviews', 'Requests sent', 'Review rate'];

// The Overview page (address "/dashboard"): empty number cards and a friendly "nothing yet" message.
export default function Overview() {
    return (
        <div className="space-y-6">
            <h1 className="text-xl font-semibold">Overview</h1>
            {/* 2 cards per row on phones, 4 per row on large screens. */}
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {KPIS.map((k) => (
                    <div key={k} className="rounded-lg border border-line bg-surface p-4">
                        <dt className="text-sm text-ink-soft">{k}</dt>
                        {/* The dash is a placeholder until real numbers exist. */}
                        <dd className="mt-1 text-2xl font-semibold">–</dd>
                    </div>
                ))}
            </dl>
            <EmptyState
                title="Nothing to show yet"
                body="Connect your Google Business Profile and add your first customers. Your numbers will appear here."
            />
        </div>
    );
}