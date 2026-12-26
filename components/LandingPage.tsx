import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MotionConfig, motion, useScroll, useSpring } from 'framer-motion';
import {
  Bot,
  Smartphone,
  Target,
  GraduationCap,
  Shield,
  ChevronRight,
  Lock,
  Globe,
  LineChart,
  CheckCircle2,
  PlayCircle,
  Fingerprint,
  Monitor,
  Sparkles,
  Youtube,
  Instagram,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// ─── Animation Variants ───
const fadeInUp = {
  initial: { opacity: 0, y: 40 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.8, ease: [0.25, 0.1, 0.25, 1] as const } },
};

const staggerContainer = {
  animate: {
    transition: {
      staggerChildren: 0.1,
    },
  },
};

// Calm, single radial light source (no scattered floating dots).
const AmbientBackdrop = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute inset-x-0 top-0 h-[760px]"
    style={{ backgroundImage: 'var(--hero-radial)' }}
  />
);

// ─── Nav Component ───
const Navbar = ({ onSignIn, ctaLabel }: { onSignIn: () => void; ctaLabel: string }) => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <motion.nav
      initial={{ y: -100, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.8, ease: 'easeOut' }}
      className={`fixed top-0 z-50 w-full transition-[background-color,border-color,padding] duration-300 ${
        scrolled
          ? 'border-b border-surface-3/80 bg-surface-0/90 py-3 shadow-2xl backdrop-blur-xl'
          : 'bg-transparent py-5'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6">
        {/* Logo */}
        <button
          type="button"
          className="flex cursor-pointer items-center gap-3"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <img src="/logo.png" alt="RupeeWise" className="h-8 w-8 object-contain" />
          </span>
          <span className="hidden text-2xl font-black tracking-tight text-text-main sm:block">
            Rupee<span className="text-primary">Wise</span>
          </span>
        </button>

        {/* Center Nav */}
        <div className="hidden items-center gap-1 rounded-full border border-surface-3/80 bg-surface-1/80 px-2 py-1.5 md:flex">
          {[
            { label: 'Features', href: '#terminal' },
            { label: 'Ecosystem', href: '#ecosystem' },
            { label: 'Academy', href: '#academy' },
          ].map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="rounded-full px-5 py-2 text-[13px] font-semibold text-text-secondary transition-colors duration-200 hover:bg-surface-2 hover:text-text-main"
            >
              {link.label}
            </a>
          ))}
        </div>

        {/* CTA */}
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={onSignIn}
          className="rounded-full bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground"
        >
          {ctaLabel}
        </motion.button>
      </div>
    </motion.nav>
  );
};

// ─── Main Landing Page ───
const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const targetRoute = user ? '/' : '/login';
  const ctaLabel = user ? 'Open App' : 'Get Started';

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen relative overflow-x-clip bg-surface-0 font-sans selection:bg-primary/40 selection:text-text-main text-text-main">
      {/* Scroll Progress Bar */}
      <motion.div
        className="fixed top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary to-secondary z-[60] origin-left"
        style={{ scaleX }}
      />

      <AmbientBackdrop />
      <Navbar onSignIn={() => navigate(targetRoute)} ctaLabel={ctaLabel} />

      <main className="relative z-10">
        {/* ═══ HERO SECTION ═══ */}
        <section className="relative min-h-[92vh] flex flex-col items-center justify-center px-4 pt-24 pb-16">
          <motion.div
            initial="initial"
            animate="animate"
            variants={staggerContainer}
            className="max-w-5xl mx-auto space-y-8 text-center relative z-10"
          >
            <div className="space-y-3">
              <h1 className="font-display text-5xl sm:text-6xl md:text-7xl lg:text-[6rem] font-extrabold leading-[0.98] tracking-[-0.035em] text-text-main">
                <motion.span variants={fadeInUp} className="block">
                  Track every rupee.
                </motion.span>
                <motion.span variants={fadeInUp} className="block text-primary">
                  Plan India-first wealth.
                </motion.span>
              </h1>
            </div>

            <motion.p
              variants={fadeInUp}
              className="max-w-2xl mx-auto text-text-secondary text-lg md:text-xl font-normal leading-relaxed"
            >
              Bank SMS expense tracking, FY 2026-27 tax planning, live NSE/BSE &amp; AMFI mutual
              fund tracking, and options payoff simulations built for Indian households.
            </motion.p>

            <motion.div
              variants={fadeInUp}
              className="flex flex-col sm:flex-row gap-4 justify-center items-center pt-4"
            >
              <button
                type="button"
                onClick={() => navigate(targetRoute)}
                className="h-14 px-9 bg-primary text-primary-foreground font-bold rounded-full text-base transition-[filter,transform] hover:brightness-105 active:translate-y-px flex items-center justify-center gap-2 group"
              >
                {ctaLabel} <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform motion-reduce:transform-none motion-reduce:transition-none" />
              </button>

              <a
                href="#terminal"
                className="h-14 px-8 border border-surface-3 text-text-main font-semibold rounded-full flex items-center justify-center gap-3 hover:bg-surface-2 transition-colors"
              >
                <PlayCircle size={20} className="text-primary" />
                <span className="text-sm">Explore features</span>
              </a>
            </motion.div>
          </motion.div>
        </section>

        {/* ═══ BENTO SHOWCASE ═══ */}
        <section id="terminal" className="px-6 py-24 max-w-7xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:auto-rows-[300px]">
            {/* Featured High-Res Card */}
            <motion.div
              whileInView={{ opacity: 1, y: 0 }}
              initial={{ opacity: 0, y: 24 }}
              viewport={{ once: true }}
              className="md:col-span-8 md:row-span-2 relative rounded-[2.5rem] overflow-hidden group border border-surface-3 hover:border-primary/40 transition-colors duration-300"
            >
              <img
                src="/dashboard.png"
                alt="RupeeWise dashboard overview"
                className="w-full h-full object-cover opacity-70"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />

              <div className="absolute bottom-0 left-0 p-8 md:p-14">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface-0/80 border border-surface-3 mb-5 font-semibold text-xs text-text-main">
                  <Monitor size={14} className="text-primary" /> Wealth cockpit
                </div>
                <h2 className="font-display text-3xl md:text-5xl font-extrabold text-text-main leading-[1.08] tracking-tight max-w-2xl mb-4">
                  Your cash, portfolio, and tax plan in one view.
                </h2>
                <p className="text-text-secondary text-base md:text-lg max-w-xl leading-relaxed">
                  Net worth, safe-to-spend balance, emergency runway, and FY 2026-27 tax regime
                  comparisons updated from your actual records.
                </p>
              </div>
            </motion.div>

            {/* Interactive Stats Card */}
            <motion.div
              whileInView={{ opacity: 1, y: 0 }}
              initial={{ opacity: 0, y: 24 }}
              viewport={{ once: true }}
              className="md:col-span-4 bg-surface-1 border border-surface-3 rounded-[2.5rem] p-9 flex flex-col justify-between overflow-hidden relative"
            >
              <div className="relative z-10 w-14 h-14 bg-secondary/10 border border-secondary/20 rounded-2xl flex items-center justify-center mb-5">
                <LineChart className="text-secondary" size={28} />
              </div>
              <div className="relative z-10">
                <h3 className="font-display text-text-main text-2xl font-bold mb-2">Wealth Pulse</h3>
                <p className="text-text-secondary text-sm leading-relaxed">
                  NSE/BSE quotes and official AMFI mutual fund NAVs with explicit freshness badges.
                </p>
              </div>
              <div className="mt-6 relative z-10 flex gap-2 items-end h-14" aria-hidden="true">
                {[30, 70, 45, 90, 60].map((h, i) => (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className="flex-1 bg-gradient-to-t from-secondary/10 to-secondary/50 rounded-t-lg"
                  />
                ))}
              </div>
            </motion.div>

            {/* AI Coach Snippet */}
            <motion.button
              type="button"
              whileInView={{ opacity: 1, y: 0 }}
              initial={{ opacity: 0, y: 24 }}
              viewport={{ once: true }}
              className="md:col-span-4 bg-primary text-primary-foreground rounded-[2.5rem] p-9 flex flex-col justify-between group cursor-pointer relative overflow-hidden text-left hover:brightness-105 transition-[filter]"
              onClick={() => navigate(targetRoute)}
            >
              <img
                src="/coach.png"
                alt="AI money coach"
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />
              <div className="relative z-10 flex justify-between items-start w-full text-text-main">
                <div className="w-12 h-12 bg-surface-0/70 rounded-2xl flex items-center justify-center border border-surface-3 text-text-main">
                  <Bot size={24} />
                </div>
                <div className="w-9 h-9 bg-surface-0/70 rounded-full flex items-center justify-center text-text-main">
                  <ChevronRight size={20} />
                </div>
              </div>
              <div className="relative z-10 text-text-main mt-8">
                <h3 className="font-display text-2xl font-bold mb-1.5 tracking-tight">
                  AI Wealth Coach
                </h3>
                <p className="text-slate-100/90 text-sm leading-relaxed">
                  Statement parsing, tax explanations, and threaded Q&amp;A grounded in Indian rules.
                </p>
              </div>
            </motion.button>
          </div>
        </section>

        {/* ═══ INNOVATION HORIZON ═══ */}
        <section id="ecosystem" className="py-24 px-6 relative bg-gradient-to-b from-transparent to-black/40">
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-16 items-center">
            <motion.div
              whileInView={{ opacity: 1, y: 0 }}
              initial={{ opacity: 0, y: 24 }}
              viewport={{ once: true }}
              className="space-y-8"
            >
              <h2 className="font-display text-4xl md:text-6xl font-extrabold text-text-main leading-[1.04] tracking-tight">
                Everything you track. <span className="text-text-secondary">One calm workspace.</span>
              </h2>

              <div className="space-y-6 pt-2">
                {[
                  {
                    id: 'upi-tracker',
                    icon: Smartphone,
                    title: 'Smart Expense & SMS Paste',
                    desc: 'Paste bank SMS alerts or type naturally to log every rupee with automatic deduplication.',
                  },
                  {
                    id: 'sandbox',
                    icon: Target,
                    title: 'Pro-Tier Sandbox',
                    desc: 'Strategy backtesting, exact options payoffs, and 1,000-path Monte Carlo projections.',
                  },
                  {
                    id: 'academy',
                    icon: GraduationCap,
                    title: 'Capital Academy',
                    desc: 'Curated India-first learning tracks covering SIPs, insurance, credit scores, and FY 26-27 tax.',
                  },
                ].map((item) => (
                  <div
                    key={item.id}
                    id={item.id}
                    className="flex gap-5 scroll-mt-28"
                  >
                    <div className="mt-1 w-11 h-11 shrink-0 bg-surface-1 border border-white/10 rounded-2xl flex items-center justify-center">
                      <item.icon size={19} className="text-primary" />
                    </div>
                    <div>
                      <h3 className="text-slate-100 font-bold text-lg mb-1">{item.title}</h3>
                      <p className="text-slate-300 text-sm leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div
              whileInView={{ opacity: 1, y: 0 }}
              initial={{ opacity: 0, y: 24 }}
              viewport={{ once: true }}
              className="relative"
            >
              <div className="relative glass-panel rounded-[2.5rem] p-8 md:p-10 border-primary/20">
                <div className="space-y-6">
                  <div className="flex justify-between items-center bg-white/[0.04] p-5 rounded-2xl border border-white/10">
                    <div className="flex gap-3.5 items-center">
                      <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center text-primary-foreground font-bold">
                        <CheckCircle2 size={20} />
                      </div>
                      <span className="font-bold text-slate-100">Smart SMS parsing</span>
                    </div>
                    <div className="text-primary text-sm font-semibold">OTP-Safe</div>
                  </div>
                  <div className="p-6 bg-black/45 rounded-2xl border border-white/10 space-y-3">
                    <p className="text-xs text-slate-400 font-semibold">
                      Sample insight
                    </p>
                    <p className="text-base font-medium text-slate-200 leading-relaxed">
                      &ldquo;Your savings rate rose after budget adjustments and the monthly SIP
                      step-up plan.&rdquo;
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center">
                        <Sparkles size={13} className="text-primary" />
                      </div>
                      <span className="text-primary font-semibold text-xs">
                        Coach summary
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(targetRoute)}
                    className="w-full py-3.5 bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 rounded-2xl text-slate-100 font-semibold text-sm transition-colors text-center cursor-pointer"
                  >
                    Open Dashboard
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ═══ CTA SECTION ═══ */}
        <section className="px-6 py-28 relative flex flex-col items-center justify-center text-center overflow-hidden">
          <div className="max-w-3xl space-y-8 relative z-10">
            <h2 className="font-display text-4xl sm:text-5xl md:text-6xl font-extrabold text-text-main leading-[1.04] tracking-tight">
              Built for <span className="text-primary">Indian money decisions.</span>
            </h2>

            <p className="text-text-secondary text-lg max-w-xl mx-auto leading-relaxed">
              No brokerage login required. Explore with opt-in sample data, import bank CSVs when
              ready, and export everything as JSON anytime.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-2">
              <button
                type="button"
                onClick={() => navigate(targetRoute)}
                className="h-14 px-10 bg-primary text-primary-foreground font-bold rounded-full text-base transition-[filter] hover:brightness-105"
              >
                {user ? 'Go to Dashboard' : 'Start Free Today'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 pt-2 text-text-secondary font-semibold text-xs">
              <span className="flex items-center gap-2">
                <Lock size={13} /> TLS Encrypted
              </span>
              <span className="flex items-center gap-2">
                <Globe size={13} /> Open Signup
              </span>
              <span className="flex items-center gap-2">
                <Shield size={13} /> Row-Level Security
              </span>
            </div>
          </div>
        </section>
      </main>

      {/* ═══ FOOTER ═══ */}
      <footer className="relative z-10 bg-surface-1 pt-20 pb-10 px-6">
        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent" />

        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-12 mb-16">
            {/* Brand */}
            <div className="col-span-2 md:col-span-1 space-y-5">
              <button
                type="button"
                className="flex items-center gap-2.5 cursor-pointer"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                <img src="/logo.png" alt="RupeeWise" className="w-8 h-8 object-contain" />
                <span className="text-text-main text-lg font-black tracking-tight">RupeeWise</span>
              </button>
              <p className="text-text-secondary text-sm leading-relaxed max-w-xs">
                The personal finance operating system for India&apos;s next generation of wealth
                builders.
              </p>
            </div>

            {/* Product */}
            <div className="space-y-4">
              <h6 className="text-text-main font-semibold text-sm">Product</h6>
              <ul className="space-y-3 text-text-secondary text-sm">
                <li>
                  <a href="#sandbox" className="hover:text-text-main transition-colors">
                    Simulator
                  </a>
                </li>
                <li>
                  <a href="#ecosystem" className="hover:text-text-main transition-colors">
                    Ecosystem
                  </a>
                </li>
                <li>
                  <a href="#academy" className="hover:text-text-main transition-colors">
                    Academy
                  </a>
                </li>
                <li>
                  <Link to={targetRoute} className="hover:text-text-main transition-colors">
                    Dashboard
                  </Link>
                </li>
              </ul>
            </div>

            {/* Social */}
            <div className="space-y-4">
              <h6 className="text-text-main font-semibold text-sm">Socials</h6>
              <div className="flex gap-4">
                <a
                  href="https://www.instagram.com/rupeewise.money/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="RupeeWise on Instagram"
                  className="w-10 h-10 rounded-full bg-surface-2 border border-surface-3 flex items-center justify-center text-text-secondary hover:text-text-main hover:bg-surface-3 transition-colors"
                >
                  <Instagram size={18} />
                </a>
                <a
                  href="https://www.youtube.com/@rupeewisesp"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="RupeeWise on YouTube"
                  className="w-10 h-10 rounded-full bg-surface-2 border border-surface-3 flex items-center justify-center text-text-secondary hover:text-text-main hover:bg-surface-3 transition-colors"
                >
                  <Youtube size={18} />
                </a>
              </div>
            </div>

            {/* Legal */}
            <div className="space-y-4">
              <h6 className="text-text-main font-semibold text-sm">Legal</h6>
              <ul className="space-y-3 text-text-secondary text-sm">
                <li>
                  <Link to="/privacy" className="hover:text-text-main transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-text-main transition-colors">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to="/risk" className="hover:text-text-main transition-colors">
                    Risk Disclosure
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="border-t border-surface-3 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
            <p className="text-text-secondary text-xs">
              &copy; {new Date().getFullYear()} RupeeWise Technologies. All rights reserved.
            </p>
            <div className="flex items-center gap-6 text-text-secondary text-xs">
              <span className="flex items-center gap-1.5">
                <Lock size={12} /> Encrypted
              </span>
              <span className="flex items-center gap-1.5">
                <Shield size={12} /> Row-Level Security
              </span>
              <span className="flex items-center gap-1.5">
                <Fingerprint size={12} /> Privacy-First
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
};

export default LandingPage;
