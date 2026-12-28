'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export default function LoginPage() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);
        setSubmitting(true);

        try {
            await api('/auth/login', {
                method: 'POST',
                body: JSON.stringify({
                    email: email.trim(),
                    password,
                }),
            });
            router.push('/dashboard');
        } catch (err) {
            if (err instanceof ApiError) {
                setError(err.message);
            } else {
                setError('Unable to sign in. Please try again.');
            }
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <main className="min-h-screen flex items-center justify-center px-4 py-12">
            <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900/70 p-8 shadow-xl">
                <div className="mb-6">
                    <p className="text-xs uppercase tracking-wider text-slate-400">Review Defender</p>
                    <h1 className="mt-1 text-2xl font-semibold text-white">Sign in</h1>
                    <p className="mt-1 text-sm text-slate-400">
                        Access your organization dashboard.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <Input
                        label="Work email"
                        name="email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@glowsalon.com"
                    />
                    <Input
                        label="Password"
                        name="password"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                    />

                    {error && (
                        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
                            {error}
                        </p>
                    )}

                    <Button type="submit" disabled={submitting} className="w-full">
                        {submitting ? 'Signing in...' : 'Sign in'}
                    </Button>
                </form>

                <p className="mt-6 text-center text-sm text-slate-400">
                    Need an account?{' '}
                    <Link href="/signup" className="text-white underline underline-offset-4 hover:text-slate-200">
                        Create workspace
                    </Link>
                </p>
            </div>
        </main>
    );
}
