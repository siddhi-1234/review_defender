'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface LocationResponse {
    data?: {
        id?: string;
        name?: string;
    };
}

export default function OnboardingPage() {
    const router = useRouter();
    const [businessName, setBusinessName] = useState('');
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
            if (businessName.trim()) payload.businessName = businessName.trim();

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
        <main className="min-h-screen flex items-center justify-center px-4 py-12">
            <div className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900/70 p-8 shadow-xl">
                <div className="mb-6">
                    <p className="text-xs uppercase tracking-wider text-slate-400">Onboarding · Step 1 of 1</p>
                    <h1 className="mt-1 text-2xl font-semibold text-white">Set up your business &amp; first location</h1>
                    <p className="mt-1 text-sm text-slate-400">
                        Add your primary branch so requests, customers, and reviews are scoped correctly.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <Input
                        label="Business name (optional if already set)"
                        name="businessName"
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Glow Salon"
                    />
                    <Input
                        label="First location name"
                        name="locationName"
                        type="text"
                        required
                        value={locationName}
                        onChange={(e) => setLocationName(e.target.value)}
                        placeholder="Downtown Flagship"
                    />
                    <Input
                        label="Address"
                        name="address"
                        type="text"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="120 Main St, Suite 200"
                    />
                    <Input
                        label="Phone"
                        name="phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 555 0199"
                    />

                    {error && (
                        <p
                            role="alert"
                            className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300"
                        >
                            {error}
                        </p>
                    )}

                    <div className="flex items-center gap-3 pt-2">
                        <Button type="submit" disabled={submitting} className="flex-1">
                            {submitting ? 'Saving location...' : 'Save and continue'}
                        </Button>
                        <Link
                            href="/dashboard"
                            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
                        >
                            Skip for now
                        </Link>
                    </div>
                </form>
            </div>
        </main>
    );
}
