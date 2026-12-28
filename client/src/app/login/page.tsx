'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { api, ApiError } from '@/lib/api';

export default function LoginPage() {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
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
        <AuthShell
            badge="Welcome back"
            title="Sign in to your workspace"
            subtitle="Enter your work credentials to manage locations, requests, and reviews."
            footer={
                <>
                    Don&apos;t have a workspace yet?{' '}
                    <Link
                        href="/signup"
                        className="font-semibold text-sky-700 hover:text-sky-800 underline underline-offset-4"
                    >
                        Create one free
                    </Link>
                </>
            }
        >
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

                <div className="space-y-1">
                    <div className="relative">
                        <Input
                            label="Password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="absolute right-3 top-[34px] text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                            {showPassword ? 'Hide' : 'Show'}
                        </button>
                    </div>
                </div>

                {error && (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                    >
                        <span className="mt-0.5 font-bold">!</span>
                        <span>{error}</span>
                    </div>
                )}

                <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 rounded-xl font-medium shadow-sm transition-all active:scale-[0.99]"
                >
                    {submitting ? 'Signing in...' : 'Sign in to dashboard →'}
                </Button>
            </form>
        </AuthShell>
    );
}
