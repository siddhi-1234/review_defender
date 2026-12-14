/* It is a text box with a visible label above it. 
When you pass an error, the border turns red and the 
message shows underneath. It also sends the right hints 
to screen readers.
we need it becoz Every form we build (login, add customer, settings) 
uses it. Clear labels and error messages are accessibility
 requirements in our PRD. */



import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

// A text box can take every normal input property (type, value, onChange, placeholder...),
// plus a visible label and an optional error message.
type Props = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string };

// Labelled text box. Example: <Input label="Phone number" error={phoneError} />
export function Input({ label, error, id, className, ...rest }: Props) {
    // The label and the box are linked by an id, so clicking the label focuses the box and
    // screen readers read them together. Without an id we make one: "Phone number" becomes "phone-number".
    const inputId = id ?? label.toLowerCase().replace(/\s+/g, '-');
    return (
        <div className="flex flex-col gap-1">
            <label htmlFor={inputId} className="text-sm font-medium text-ink">
                {label}
            </label>
            {/* aria-invalid and aria-describedby tell screen readers the field has an error and where its text is. */}
            <input
                id={inputId}
                aria-invalid={!!error}
                aria-describedby={error ? `${inputId}-error` : undefined}
                className={cn(
                    'min-h-10 rounded-md border bg-surface px-3 text-sm',
                    // Red border when there is an error, normal border otherwise.
                    error ? 'border-bad' : 'border-line',
                    className,
                )}
                {...rest}
            />
            {/* Show the error message under the box only when there is one. */}
            {error && (
                <p id={`${inputId}-error`} className="text-sm text-bad">
                    {error}
                </p>
            )}
        </div>
    );
}