/* It builds the dashboard frame: sidebar, a top bar with the server 
status badge, and the content area.
Why we need it: All dashboard pages(Overview, Reviews, Requests...) 
share it, so we build it once. */

import { ApiStatus } from '@/components/layout/ApiStatus';
import { Sidebar } from '@/components/layout/Sidebar';

// The frame shared by every dashboard page: menu on the side, a top bar, and the page content.
// On phones the menu sits on top; from laptop width (md) it becomes a 14rem column on the left.
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen md:grid md:grid-cols-[14rem_1fr]">
            <Sidebar />
            {/* min-w-0 stops wide content from pushing the page sideways on small screens. */}
            <div className="min-w-0">
                <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 md:px-8">
                    <span className="text-sm text-ink-soft">Your business</span>
                    {/* Shows "Server connected" when the website can reach the API. */}
                    <ApiStatus />
                </header>
                {/* The current dashboard page is drawn here. */}
                <main className="px-4 py-6 md:px-8">{children}</main>
            </div>
        </div>
    );
}