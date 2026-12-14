/** Join class names, skipping falsy values. */
export function cn(...parts: Array<string | false | null | undefined>) {
    // Example: cn('p-4', isActive && 'bg-ink') gives 'p-4 bg-ink' when isActive is true, and 'p-4' when false.
    // filter(Boolean) throws away false, null, undefined and empty strings before joining with spaces.
    return parts.filter(Boolean).join(' ');
}