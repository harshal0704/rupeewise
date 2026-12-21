import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText } from 'lucide-react';

const TermsOfUse: React.FC = () => {
  return (
    <div className="min-h-screen bg-surface-0 text-text-main px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link to="/welcome" className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-main">
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="mt-5 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
            <FileText size={21} />
          </span>
          <div>
            <h1 className="text-2xl font-black tracking-tight md:text-3xl">
              <span className="gradient-text-hero">Terms of Use</span>
            </h1>
            <p className="text-xs text-text-muted">Version 2.0 · Last updated 20 December 2026</p>
          </div>
        </div>

        <div className="mt-6 space-y-5 rounded-3xl border border-surface-3 bg-surface-1 p-5 sm:p-7 text-sm text-text-secondary leading-relaxed">
          <section>
            <h2 className="text-sm font-bold text-text-main">1. Service description</h2>
            <p className="mt-1.5">
              RupeeWise is a personal-finance tracking, planning, tax-estimation and trading-simulation
              tool. It does not provide banking, payment, brokerage, custody or execution services, and
              does not manage money on your behalf.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">2. Not financial advice</h2>
            <p className="mt-1.5">
              RupeeWise is not a SEBI-registered investment adviser, research analyst or portfolio
              manager. Content, calculators, AI responses and screeners are for education and
              information only and are not a recommendation to buy or sell any security.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">3. Market data</h2>
            <p className="mt-1.5">
              Quotes and NAVs come from third-party sources (Yahoo Finance, AMFI via api.mfapi.in) and
              may be delayed, cached or unavailable. Freshness labels and as-of timestamps are shown
              wherever prices appear. We never fabricate live prices; when an upstream provider fails,
              data is marked unavailable or stale.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">4. Tax estimates</h2>
            <p className="mt-1.5">
              Tax calculations implement published rules for FY 2024-25 to 2026-27 as deterministic
              estimates. They may not cover every personal circumstance and are not a substitute for a
              Chartered Accountant.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">5. Your responsibilities</h2>
            <p className="mt-1.5">
              Keep your login credentials secure, only upload documents you are authorised to share, and
              verify figures before acting. Sample data is clearly labelled, opt-in and removable.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">6. Account termination</h2>
            <p className="mt-1.5">
              You may export your data and permanently delete your account at any time from Settings.
              Continued misuse, attempted unauthorized access or abuse of server resources may result in
              suspension.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">7. Limitation of liability</h2>
            <p className="mt-1.5">
              The service is provided “as is” without warranties. To the extent permitted by law,
              RupeeWise is not liable for investment, tax or trading decisions made using the app.
            </p>
          </section>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 text-sm">
          <Link to="/privacy" className="text-primary font-semibold">Privacy Policy</Link>
          <Link to="/risk" className="text-primary font-semibold">Risk Disclosure</Link>
          <Link to="/login" className="text-text-secondary">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
};

export default TermsOfUse;
