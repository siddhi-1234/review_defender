// A friendly box shown when a screen has no data yet (every new account starts empty).
// Example: <EmptyState title="No reviews yet" body="They will appear here." action={<Button>Connect Google</Button>} />
export function EmptyState({
    title, // short heading
    body, // one or two sentences explaining what to do next
    action, // optional button or link shown under the text
}: {
    title: string;
    body: string;
    action?: React.ReactNode;
}) {
    return (
        <div className="rounded-lg border border-dashed border-line bg-surface px-6 py-12 text-center">
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-ink-soft">{body}</p>
            {/* Only draw the action area when an action was given. */}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}