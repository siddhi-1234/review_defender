'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useMemo, useState } from 'react';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { api, ApiError } from '@/lib/api';

interface RegisterResponse {
    user?: {
        id?: string;
        name?: string;
        email?: string;
        role?: string;
        orgId?: string;
    };
}

function getPasswordStrength(pw: string) {
    let score = 0;
    if (pw.length >= 8) score += 1;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
    if (/\d/.test(pw)) score += 1;
    if (/[^A-Za-z0-9]/.test(pw)) score += 1;

    const labels = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
    const colors = ['bg-slate-200', 'bg-red-500', 'bg-amber-500', 'bg-sky-500', 'bg-emerald-500'];
    return { score, label: pw ? labels[score] : 'At least 8 characters', color: colors[score] };
}

function formatApiError(err: ApiError): string {
    if (err.details && typeof err.details === 'object') {
        const fieldMessages = Object.values(err.details as Record<string, unknown>)
            .flatMap((v) => (Array.isArray(v) ? v : [v]))
            .filter((v): v is string => typeof v === 'string' && v.length > 0);
        if (fieldMessages.length > 0) {
            return fieldMessages[0];
        }
    }
    return err.message;
}

export default function SignupPage() {
    const router = useRouter();
    const [organizationName, setOrganizationName] = useState('');
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const strength = useMemo(() => getPasswordStrength(password), [password]);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);
        setSubmitting(true);

        try {
            await api<RegisterResponse>('/auth/register', {
                method: 'POST',
                body: JSON.stringify({
                    organizationName: organizationName.trim(),
                    name: name.trim(),
                    email: email.trim(),
                    password,
                }),
            });
            router.push('/onboarding');
        } catch (err) {
            if (err instanceof ApiError) {
                setError(formatApiError(err));
            } else {
                setError('Could not create your account. Please try again.');
            }
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <AuthShell
            badge="Get started"
            title="Create your organization"
            subtitle="Set up your owner account and launch your first location in under a minute."
            footer={
                <>
                    Already have an account?{' '}
                    <Link
                        href="/login"
                        className="font-semibold text-sky-700 hover:text-sky-800 underline underline-offset-4"
                    >
                        Sign in
                    </Link>
                </>
            }
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                    label="Business or brand name"
                    name="organizationName"
                    type="text"
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="Herbal Saloon"
                />

                <Input
                    label="Your full name"
                    name="name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Rakesh Patel"
                />

                <Input
                    label="Work email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="rakeshPatel543@gmail.com"
                />

                <div className="space-y-2">
                    <div className="relative">
                        <Input
                            label="Password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Create a strong password"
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

                    <div className="space-y-1">
                        <div className="grid grid-cols-4 gap-1.5">
                            {[1, 2, 3, 4].map((step) => (
                                <div
                                    key={step}
                                    className={`h-1.5 rounded-full transition-all duration-300 ${strength.score >= step ? strength.color : 'bg-slate-200'
                                        }`}
                                />
                            ))}
                        </div>
                        <p className="text-xs text-slate-500 flex justify-between">
                            <span>Password strength</span>
                            <span className="font-medium text-slate-700">{strength.label}</span>
                        </p>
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
                    {submitting ? 'Creating workspace...' : 'Create workspace & continue →'}
                </Button>
            </form>
        </AuthShell>
    );
}
