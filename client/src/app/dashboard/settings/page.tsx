import { EmptyState } from '@/components/ui/EmptyState';

// Placeholder Settings page (address "/dashboard/settings"). The real content is built in a later milestone.
export default function SettingsPage() {
    return (
        <div className="space-y-6">
            <h1 className="text-xl font-semibold">Settings</h1>
            <EmptyState title="Nothing here yet" body="Business details, Google connection and team settings will live here." />
        </div>
    );
}