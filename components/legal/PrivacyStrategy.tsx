import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

const PrivacyStrategy: React.FC = () => {
  return (
    <div className="min-h-screen bg-surface-0 text-text-main px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link to="/welcome" className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-main">
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="mt-5 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
            <ShieldCheck size={21} />
          </span>
          <div>
            <h1 className="text-2xl font-black tracking-tight md:text-3xl">
              <span className="gradient-text-hero">Privacy Policy</span>
            </h1>
            <p className="text-xs text-text-muted">Version 2.0 · Last updated 20 December 2026</p>
          </div>
        </div>

        <div className="mt-6 space-y-5 rounded-3xl border border-surface-3 bg-surface-1 p-5 sm:p-7 text-sm text-text-secondary leading-relaxed">
          <section>
            <h2 className="text-sm font-bold text-text-main">1. What we store</h2>
            <p className="mt-1.5">
              RupeeWise stores the profile, preferences, accounts, transactions, goals, portfolio
              holdings, tax records, chat history and notifications you create. Data is held in your
              Neon Postgres database with row-level security and accessed by serverless functions using
              your verified Neon Auth session.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">2. Authentication</h2>
            <p className="mt-1.5">
              Sign-in is handled by Neon Auth (managed Better Auth). We support email + password,
              Google OAuth and one-time email codes. Password hashing, session cookies and OAuth
              tokens are managed by Neon Auth; RupeeWise never sees your password.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">3. Where data is processed</h2>
            <p className="mt-1.5">
              The app is hosted on Vercel. Market quotes are fetched server-side from Yahoo Finance and
              official AMFI mutual fund NAVs from api.mfapi.in. Indian finance RSS feeds are parsed
              server-side. AI requests go through our serverless AI gateway to configured providers
              (Groq/Gemini). Provider API keys are stored only in server environment variables and are
              never shipped to the browser.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">4. Uploads & optional keys</h2>
            <p className="mt-1.5">
              Optional avatars, ITR documents and invoices you upload are stored in a configured object
              store (such as Vercel Blob or Cloudinary) under a per-user path. If you choose to provide
              your own AI key under Settings → Advanced, it is kept only in sessionStorage for the
              current tab and is not written to our database or localStorage.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">5. What we do not do</h2>
            <p className="mt-1.5">
              We do not sell your data, run browser-side CORS proxies, or store plaintext provider keys
              in localStorage. Local drafts use versioned keys that can be cleared selectively without
              wiping unrelated data.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">6. Your controls</h2>
            <p className="mt-1.5">
              From Settings you can export all of your data as JSON, clear sample data, and permanently
              delete your account. Account deletion removes your database rows (cascading across
              user-owned tables), uploaded blobs and your Neon Auth user. Deletion requires typing
              DELETE to confirm.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">7. Contact</h2>
            <p className="mt-1.5">
              For privacy questions, use the in-app Settings → Export/Delete controls or contact the
              operator of this RupeeWise deployment.
            </p>
          </section>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 text-sm">
          <Link to="/terms" className="text-primary font-semibold">Terms of Use</Link>
          <Link to="/risk" className="text-primary font-semibold">Risk Disclosure</Link>
          <Link to="/login" className="text-text-secondary">Sign in to manage your data</Link>
        </div>
      </div>
    </div>
  );
};

export default PrivacyStrategy;
