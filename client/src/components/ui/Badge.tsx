/* It is a small coloured pill for statuses, in four tones: 
grey, green, red and blue.
Why we need it: Our screens show many statuses, such as delivered, 
failed, opted-out and "Server connected". 
One component keeps them consistent. */

import { cn } from '@/lib/cn';

// Small coloured label for statuses. Example: <Badge tone="ok">Delivered</Badge>
export function Badge({
    tone = 'neutral', // colour theme; grey unless told otherwise
    children, // the text shown inside the badge
}: {
    tone?: 'neutral' | 'ok' | 'bad' | 'info';
    children: React.ReactNode;
}) {
    return (
        <span
            className={cn(
                // Shared look: small, fully rounded pill.
                'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                // One background and text colour pair per tone.
                tone === 'neutral' && 'bg-paper text-ink-soft',
                tone === 'ok' && 'bg-ok-tint text-ok',
                tone === 'bad' && 'bg-bad-tint text-bad',
                tone === 'info' && 'bg-harbor-tint text-harbor',
            )}
        >
            {children}
        </span>
    );
}