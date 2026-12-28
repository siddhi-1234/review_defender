'use client';

import Link from 'next/link';
import { ReactNode } from 'react';

interface AuthShellProps {
    badge: string;
    title: string;
    subtitle: string;
    children: ReactNode;
    footer?: ReactNode;
}

export function AuthShell({ badge, title, subtitle, children, footer }: AuthShellProps) {
    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 grid lg:grid-cols-12">
            {/* Left Brand Showcase Panel */}
            <aside className="hidden lg:flex lg:col-span-5 xl:col-span-6 relative overflow-hidden bg-slate-900 text-white p-12 flex-col justify-between">
                {/* Subtle ambient gradient & grid */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.22),transparent_55%),radial-gradient(circle_at_bottom_right,rgba(99,102,241,0.18),transparent_55%)]"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 opacity-20 [background-image:radial-gradient(#94a3b8_1px,transparent_1px)] [background-size:20px_20px]"
                />

                {/* Brand Mark */}
                <div className="relative z-10 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 border border-sky-400/30 text-sky-300 font-bold tracking-tight">
                        RD
                    </div>
                    <div>
                        <span className="text-base font-semibold tracking-tight text-white">Review Defender</span>
                        <span className="block text-xs text-slate-400">Reputation &amp; Multi-Location Ops</span>
                    </div>
                </div>

                {/* Center Value Pitch + Interactive Preview Card */}
                <div className="relative z-10 my-auto max-w-md space-y-6">
                    <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse" />
                        Multi-location review protection
                    </div>

                    <h2 className="text-3xl font-semibold tracking-tight leading-tight text-white">
                        Turn happy visits into 5-star public proof—before issues go public.
                    </h2>
                    <p className="text-sm leading-relaxed text-slate-300">
                        Centralize customer feedback across every branch, route private concerns to managers instantly, and protect your brand reputation with full audit visibility.
                    </p>

                    {/* Mini Live Metric Preview Card */}
                    <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-md p-5 space-y-4 shadow-2xl">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-xs text-slate-400">Average Location Rating</p>
                                <p className="text-2xl font-semibold text-white mt-0.5">
                                    4.9 <span className="text-sm font-normal text-amber-400">★★★★★</span>
                                </p>
                            </div>
                            <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 text-xs font-medium text-emerald-300">
                                +28% this month
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-xs">
                            <div>
                                <p className="text-slate-400">Branches</p>
                                <p className="font-semibold text-white mt-0.5">Role-scoped</p>
                            </div>
                            <div>
                                <p className="text-slate-400">Audit Trail</p>
                                <p className="font-semibold text-white mt-0.5">100% logged</p>
                            </div>
                            <div>
                                <p className="text-slate-400">Isolation</p>
                                <p className="font-semibold text-white mt-0.5">Tenant-locked</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer Note */}
                <div className="relative z-10 flex items-center justify-between text-xs text-slate-400">
                    <span>Enterprise-grade tenant isolation</span>
                    <Link href="/" className="text-slate-300 hover:text-white transition-colors">
                        ← Back to home
                    </Link>
                </div>
            </aside>

            {/* Right Interactive Form Column */}
            <main className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center px-4 py-10 sm:px-8 lg:px-14">
                <div className="mx-auto w-full max-w-md">
                    {/* Mobile Brand Header */}
                    <div className="mb-8 flex items-center justify-between lg:hidden">
                        <Link href="/" className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white text-sm font-bold">
                                RD
                            </div>
                            <span className="font-semibold text-slate-900">Review Defender</span>
                        </Link>
                        <Link href="/" className="text-xs font-medium text-slate-500 hover:text-slate-900">
                            Home
                        </Link>
                    </div>

                    <div className="rounded-2xl border border-slate-200/90 bg-white p-7 sm:p-9 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.12)] transition-all">
                        <div className="mb-6">
                            <span className="inline-block rounded-md bg-sky-50 px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-sky-700">
                                {badge}
                            </span>
                            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
                            <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
                        </div>

                        {children}
                    </div>

                    {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
                </div>
            </main>
        </div>
    );
}
