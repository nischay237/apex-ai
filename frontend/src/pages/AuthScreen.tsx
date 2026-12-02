import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowUpRight, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { AuthResponse } from '@/types/apex';
import { Button, Input } from '@/components/ui';

const authSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').optional().or(z.literal('')),
  organizationName: z.string().trim().min(2, 'Organization name must be at least 2 characters').optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid work email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

type AuthFormValues = z.infer<typeof authSchema>;

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [serverError, setServerError] = useState<string | null>(null);
  const setAuth = useAuthStore((s) => s.setAuth);
  const { theme, toggleTheme } = useUiStore();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: {
      fullName: 'Nischay Srivastava',
      organizationName: 'Apex Engineering',
      email: 'architect@apexai.dev',
      password: 'ApexStrong#2026',
    },
  });

  const onSubmit = async (values: AuthFormValues) => {
    setServerError(null);
    if (mode === 'register' && (!values.fullName?.trim() || !values.organizationName?.trim())) {
      setServerError('Full name and organization name are required to initialize a workspace.');
      return;
    }
    try {
      const endpoint = mode === 'register' ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const body =
        mode === 'register'
          ? {
              email: values.email,
              password: values.password,
              fullName: values.fullName,
              organizationName: values.organizationName,
            }
          : { email: values.email, password: values.password };
      const data = await api.post<AuthResponse>(endpoint, body);
      setAuth(data);
    } catch (err: unknown) {
      setServerError(err instanceof Error ? err.message : 'Authentication failed');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex flex-col">
      <header className="h-14 border-b border-[var(--border-secondary)] bg-[var(--bg-secondary)] px-5 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="#171C26" stroke="#242B37" strokeWidth="1.2" />
            <path d="M12 5.5L17.5 17H14.8L12 11.1L9.2 17H6.5L12 5.5Z" fill="#7C8CFF" />
            <circle cx="12" cy="15.8" r="1.4" fill="#35B779" />
          </svg>
          <span className="text-[14px] font-semibold tracking-[-0.02em]">APEX AI</span>
          <span className="hidden sm:inline text-[12px] text-[var(--text-muted)]">
            · Autonomous Software Engineering &amp; Operations
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="h-8 w-8 rounded-[7px] border border-[var(--border-secondary)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
          <a
            href="https://github.com/nischay237/apex-ai"
            target="_blank"
            rel="noreferrer"
            className="h-8 px-3 rounded-[7px] border border-[var(--border-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
          >
            Documentation <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left: Technical Platform Overview */}
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[6px] border border-[var(--border-primary)] bg-[var(--bg-card)] text-[11px] font-mono text-[var(--text-secondary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--semantic-success)]" />
              Control Plane v1 · Controlled Autonomy
            </div>

            <div className="space-y-2.5">
              <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-[1.15] text-[var(--text-primary)]">
                Autonomous software engineering, built for production governance.
              </h1>
              <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                Orchestrate specialized engineering, QA, security, DevOps, and SRE agents with isolated sandboxes, deterministic scanners, and durable human-in-the-loop checkpoints.
              </p>
            </div>

            <div className="rounded-[10px] border border-[var(--border-secondary)] bg-[var(--bg-card)] divide-y divide-[var(--border-secondary)] text-[12px]">
              {[
                { k: 'Control Plane', v: 'Java 21 · Spring Boot 4.1 · PostgreSQL RLS · Transactional Outbox' },
                { k: 'Execution Plane', v: 'Python 3.13 · LangGraph 1.2 · Hybrid RAG · AST Repo Graph' },
                { k: 'Isolation Boundary', v: 'Dedicated Sandbox Orchestrator · Zero docker.sock in AI Engine' },
                { k: 'Security & Auth', v: 'Argon2id · Rotating Refresh Families · 6-Role RBAC · HMAC' },
              ].map((row) => (
                <div key={row.k} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="font-medium text-[var(--text-primary)]">{row.k}</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">{row.v}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Clean Zod-Validated Authentication Card */}
          <div className="lg:col-span-6">
            <div className="rounded-[12px] border border-[var(--border-primary)] bg-[var(--bg-card)] p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold text-[var(--text-primary)]">
                  {mode === 'register' ? 'Initialize organization workspace' : 'Sign in to Control Plane'}
                </h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  {mode === 'register'
                    ? 'Creates your tenant organization, default project, and 9 specialist agent configurations.'
                    : 'Authenticate with your workspace credentials.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-[8px] border border-[var(--border-secondary)] bg-[var(--bg-secondary)]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setServerError(null);
                  }}
                  className={`h-8 rounded-[6px] text-[12px] font-medium transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Create Workspace
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setServerError(null);
                  }}
                  className={`h-8 rounded-[6px] text-[12px] font-medium transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Sign In
                </button>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3.5">
                {mode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="auth-fullname" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                        Full Name
                      </label>
                      <Input id="auth-fullname" {...register('fullName')} />
                      {errors.fullName && (
                        <p className="text-[11px] text-[var(--semantic-error)] mt-1">{errors.fullName.message}</p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="auth-org" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                        Organization
                      </label>
                      <Input id="auth-org" {...register('organizationName')} />
                      {errors.organizationName && (
                        <p className="text-[11px] text-[var(--semantic-error)] mt-1">{errors.organizationName.message}</p>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Work Email
                  </label>
                  <Input id="auth-email" type="email" {...register('email')} />
                  {errors.email && (
                    <p className="text-[11px] text-[var(--semantic-error)] mt-1">{errors.email.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Password
                  </label>
                  <Input id="auth-password" type="password" {...register('password')} />
                  {errors.password && (
                    <p className="text-[11px] text-[var(--semantic-error)] mt-1">{errors.password.message}</p>
                  )}
                </div>

                {serverError && (
                  <div
                    role="alert"
                    className="rounded-[8px] border border-[var(--semantic-error-border)] bg-[var(--semantic-error-soft)] px-3 py-2 text-[12px] text-[var(--semantic-error)]"
                  >
                    {serverError}
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  <Lock className="w-3.5 h-3.5" />
                  {isSubmitting
                    ? 'Authenticating...'
                    : mode === 'register'
                    ? 'Bootstrap Organization & Sign In'
                    : 'Sign In'}
                </Button>
              </form>

              <div className="pt-3 border-t border-[var(--border-secondary)] flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--semantic-success)] shrink-0" />
                <span>Spring Security 7 · Argon2id · Persistent 5-attempt lockout · Refresh token family revocation</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
