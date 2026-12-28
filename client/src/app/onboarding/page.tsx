'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { api, ApiError } from '@/lib/api';

interface LocationResponse {
    data?: {
        id?: string;
        name?: string;
    };
}

export default function OnboardingPage() {
    const router = useRouter();
    const [locationName, setLocationName] = useState('');
    const [address, setAddress] = useState('');
    const [phone, setPhone] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);
        setSubmitting(true);

        try {
            const payload: Record<string, string> = {
                name: locationName.trim(),
            };
            if (address.trim()) payload.address = address.trim();
            if (phone.trim()) payload.phone = phone.trim();

            await api<LocationResponse>('/locations', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
            router.push('/dashboard');
        } catch (err) {
            if (err instanceof ApiError) {
                setError(err.message);
            } else {
                setError('Could not save your location. Please try again.');
            }
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <AuthShell
            badge="Step 1 of 1 · Workspace Setup"
            title="Add your first location"
            subtitle="Every review request and customer record is scoped to a branch. You can add more locations anytime."
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                    label="Location or branch name"
                    name="locationName"
                    type="text"
                    required
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="Downtown Flagship"
                />
                <Input
                    label="Street address (optional)"
                    name="address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="120 Main St, Suite 200"
                />
                <Input
                    label="Branch phone (optional)"
                    name="phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 555 0199"
                />

                {error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                    >
                        <span className="mt-0.5 font-bold">!</span>
                        <span>{error}</span>
                    </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                    <Button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 h-11 rounded-xl font-medium shadow-sm transition-all active:scale-[0.99]"
                    >
                        {submitting ? 'Saving branch...' : 'Finish setup & open dashboard →'}
                    </Button>
                    <Link
                        href="/dashboard"
                        className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                    >
                        Skip
                    </Link>
                </div>
            </form>
        </AuthShell>
    );
}
