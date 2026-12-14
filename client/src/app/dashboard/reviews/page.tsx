import { EmptyState } from '@/components/ui/EmptyState';

// Placeholder Reviews page (address "/dashboard/reviews"). The real content is built in a later milestone.
export default function ReviewsPage() {
    return (
        <div className="space-y-6">
            <h1 className="text-xl font-semibold">Reviews</h1>
            <EmptyState title="Nothing here yet" body="New Google reviews will show up here once your profile is connected." />
        </div>
    );
}