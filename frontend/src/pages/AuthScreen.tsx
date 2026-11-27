import React, { useState } from 'react';
import { ArrowUpRight, Bot, Check, ClipboardCheck, Cpu, Lock, ShieldCheck } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import type { AuthResponse } from '@/types/apex';
import { Button } from '@/components/ui';

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('architect@apexai.dev');
  const [password, setPassword] = useState('ApexStrong#2026');
  const [fullName, setFullName] = useState('Nischay Srivastava');
  const [organizationName, setOrganizationName] = useState('Apex Engineering');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setAuth = useAuthStore((s) => s.setAuth);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === 'register' ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const body =
        mode === 'register'
          ? { email, password, fullName, organizationName }
          : { email, password };
      const data = await api.post<AuthResponse>(endpoint, body);
      setAuth(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex flex-col">
      {/* Sticky Minimal Light Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#0F172A] text-emerald-300 flex items-center justify-center ring-1 ring-emerald-500/30">
              <Cpu className="w-4 h-4" />
            </div>
            <span className="font-semibold text-[16px] tracking-[-0.025em] text-[#0F172A]">APEX AI</span>
            <span className="hidden sm:inline text-xs font-mono text-slate-400">· Enterprise Control Plane</span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-semibold text-emerald-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              19-Module Console · Controlled Autonomy
            </span>
            <a
              href="https://github.com/nischay237/apex-ai"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 h-9 px-3.5 rounded-lg border border-slate-200 hover:border-slate-400 text-xs font-medium text-slate-700 hover:text-[#0F172A] transition-colors"
            >
              GitHub Repo <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      {/* Luminous Emerald · Champagne · Indigo Swiss-Grid Launch Hero */}
      <main className="flex-1 apex-hero-mesh border-b border-slate-200 flex items-center">
        <div className="max-w-[1320px] w-full mx-auto px-5 sm:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left: Crisp Elevated White Auth & Value Card */}
            <div className="lg:col-span-7">
              <div className="bg-white p-7 sm:p-10 rounded-2xl border border-white/90 shadow-[0_22px_60px_rgba(15,23,42,0.13)] max-w-xl">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 mb-4">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Autonomous Software Engineering &amp; Operations · Java 21 + Python LangGraph
                </div>

                <h1 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] leading-[1.1] text-[#0F172A]">
                  <span className="bg-[#D1FAE5]/90 px-1.5 box-decoration-clone">
                    Plan, code, verify, and ship with human control.
                  </span>
                </h1>

                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  Authenticate into your tenant-isolated workspace backed by Argon2id, rotating refresh tokens, PostgreSQL RLS, and RBAC approvals.
                </p>

                <div className="mt-6 flex gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      mode === 'register' ? 'bg-[#0F172A] text-white shadow-xs' : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    Create Workspace
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      mode === 'login' ? 'bg-[#0F172A] text-white shadow-xs' : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    Sign In
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                  {mode === 'register' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                        <input
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                          className="w-full rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Organization</label>
                        <input
                          value={organizationName}
                          onChange={(e) => setOrganizationName(e.target.value)}
                          required
                          className="w-full rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        className="w-full rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        minLength={8}
                        required
                        className="w-full rounded-lg bg-[#F7F8FA] border border-slate-200 px-3 py-2 text-sm text-[#0F172A] focus:border-[#0F172A] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 font-medium">
                      {error}
                    </div>
                  )}

                  <Button type="submit" className="w-full h-10" disabled={loading}>
                    <Lock className="w-3.5 h-3.5" />
                    {loading ? 'Authenticating...' : mode === 'register' ? 'Bootstrap Organization & Sign In' : 'Sign In to Control Plane'}
                  </Button>
                </form>

                <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center gap-2 text-[11px] text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Spring Security 7 · Argon2id · Refresh-reuse revocation · 6-role RBAC</span>
                </div>
              </div>
            </div>

            {/* Right: 3 Staggered Capability Proof Cards */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4 lg:gap-5">
              <div className="bg-white/95 backdrop-blur-md rounded-2xl p-5 border border-white border-t-2 border-t-indigo-600 shadow-[0_18px_40px_rgba(15,23,42,0.12)]">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                    <Bot className="w-4 h-4 text-indigo-600" />
                    Orchestrate
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                    9 AGENTS
                  </span>
                </div>
                <div className="space-y-2">
                  {['Architect + Independent Reviewer', 'Durable crash-restart checkpoints', 'Hard token & USD budget caps'].map((t) => (
                    <div key={t} className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#F7F8FA] border border-slate-200/75 text-xs font-medium text-slate-700">
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{t}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white/95 backdrop-blur-md rounded-2xl p-5 border border-white border-t-2 border-t-emerald-600 shadow-[0_18px_40px_rgba(15,23,42,0.12)] sm:translate-y-6">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    Isolate &amp; Guard
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                    1.00 F1
                  </span>
                </div>
                <div className="space-y-2">
                  {['Zero docker.sock in AI Engine', '8/8 sandbox escapes blocked', 'Cross-tenant RLS isolation'].map((t) => (
                    <div key={t} className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#F7F8FA] border border-slate-200/75 text-xs font-medium text-slate-700">
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{t}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white/95 backdrop-blur-md rounded-2xl p-5 border border-white border-t-2 border-t-amber-500 shadow-[0_18px_40px_rgba(15,23,42,0.12)] sm:col-span-2 sm:max-w-[330px] sm:mx-auto sm:translate-y-2">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                    <ClipboardCheck className="w-4 h-4 text-amber-700" />
                    Retrieve &amp; Prove
                  </span>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800">
                    230 CASES
                  </span>
                </div>
                <div className="space-y-2">
                  {['Hybrid RAG · 100% Recall@5', '6-state JSON Evidence Pack', 'Resilience4j + Outbox DLQ'].map((t) => (
                    <div key={t} className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#F7F8FA] border border-slate-200/75 text-xs font-medium text-slate-700">
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>{t}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Dark Technical Stack Ribbon */}
      <footer className="bg-[#0F172A] text-white py-3.5 px-5 sm:px-8">
        <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-mono text-slate-300">
            APEX AI · <span className="text-emerald-300">Zero-Trust Autonomous SWE Platform</span>
          </span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-400">
            {['Java 21', 'Spring Boot 4.1', 'Python 3.13', 'LangGraph 1.2', 'Kafka KRaft', 'pgvector RAG', 'Sandbox Orchestrator', 'React 19'].map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
