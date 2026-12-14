/* It asks the API's /health and shows a badge: connected, 
database offline, or not reachable.
Why we need it: It proves the website and the API talk to each other, 
and it helps with debugging. */

'use client'; // runs in the browser, because it asks the API for its health after the page loads

import { useEffect, useState } from 'react';
import type { HealthResponse } from '@rd/shared';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';

// A small badge in the top bar that shows whether the website can reach the API and the database.
export function ApiStatus() {
    // What we know so far: still checking, all fine, API up but database down, or API not reachable.
    const [state, setState] = useState<'loading' | 'ok' | 'degraded' | 'offline'>('loading');

    // Runs once when the page appears: ask the API's /health and store the answer.
    useEffect(() => {
        api<HealthResponse>('/health')
            .then((h) => setState(h.status)) // 'ok' or 'degraded' comes straight from the API
            .catch(() => setState('offline')); // no answer at all: the server is off or unreachable
    }, []);

    // Pick the badge text and colour for the current state.
    if (state === 'loading') return <Badge>Checking server</Badge>;
    if (state === 'ok') return <Badge tone="ok">Server connected</Badge>;
    if (state === 'degraded') return <Badge tone="bad">Server up, database offline</Badge>;
    return <Badge tone="bad">Server not reachable</Badge>;
}