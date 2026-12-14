import { EmptyState } from '@/components/ui/EmptyState';

// Placeholder Customers page (address "/dashboard/customers"). The real content is built in a later milestone.
export default function CustomersPage() {
    return (
        <div className="space-y-6">
            <h1 className="text-xl font-semibold">Customers</h1>
            <EmptyState title="Nothing here yet" body="Add customers after a completed service to ask them for a review." />
        </div>
    );
}