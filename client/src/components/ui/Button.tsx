/* It is a reusable button with three looks: primary (blue), 
secondary (outlined) and danger (red). It is at least 
40px tall so it's easy to tap, and it dims when disabled.
we need it because Every screen will have buttons. 
With one shared component they all look and behave 
the same, and a design change happens in one place. */

import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

// A button can take every normal HTML button property (onClick, disabled, type...),
// plus our own 'variant', which chooses the look.
type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger';
};

// Reusable button used everywhere, so all buttons look and behave the same.
// Example: <Button variant="secondary" onClick={save}>Save</Button>
// "...rest" holds everything else (onClick, disabled, type, children) and is passed to the real <button>.
export function Button({ variant = 'primary', className, ...rest }: Props) {
    return (
        <button
            className={cn(
                // Shared look: at least 40px tall (easy to tap), rounded, centred text, dimmed when disabled.
                'inline-flex min-h-10 items-center justify-center rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                // Colours for each variant.
                variant === 'primary' && 'bg-harbor text-white hover:bg-harbor-dark',
                variant === 'secondary' && 'border border-line bg-surface text-ink hover:bg-paper',
                variant === 'danger' && 'bg-bad text-white hover:opacity-90',
                // A page can add extra classes of its own.
                className,
            )}
            {...rest}
        />
    );
}