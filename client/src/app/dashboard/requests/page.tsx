import { EmptyState } from '@/components/ui/EmptyState';

// Placeholder Requests page (address "/dashboard/requests"). The real content is built in a later milestone.
export default function RequestsPage() {
    return (
        <div className="space-y-6">
            <h1 className="text-xl font-semibold">Requests</h1>
            <EmptyState title="Nothing here yet" body="Review requests you send to customers will be listed here." />
        </div>
    );
}