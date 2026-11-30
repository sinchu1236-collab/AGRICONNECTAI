import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  Landmark,
  MapPin,
  ShieldCheck,
  Wallet as WalletIcon,
  XCircle,
} from 'lucide-react';
import type { TranslationDict } from '../i18n/languages';
import type { BankLoan, BankLoanScheme, User, Wallet } from '../types';
import { MandiMapPanel } from './MandiMapPanel';

interface BankLoanViewProps {
  user: User | null;
  token: string | null;
  wallet: Wallet | null;
  t: TranslationDict;
  onOpenAuth: () => void;
  onRefreshGlobal: () => void;
}

interface LoanEligibility {
  instant_limit_inr: number;
  max_eligible_inr: number;
  basis: string;
}

function calculateEmiPreview(principal: number, annualRatePct: number, tenureMonths: number) {
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isFinite(tenureMonths) || tenureMonths <= 0) {
    return { monthlyEmi: 0, totalRepayable: 0, totalInterest: 0 };
  }
  const r = annualRatePct / 12 / 100;
  if (r <= 0) {
    const emi = Math.round(principal / tenureMonths);
    const total = emi * tenureMonths;
    return { monthlyEmi: emi, totalRepayable: total, totalInterest: Math.max(0, total - principal) };
  }
  const factor = Math.pow(1 + r, tenureMonths);
  const emi = Math.round((principal * r * factor) / (factor - 1));
  const total = emi * tenureMonths;
  return {
    monthlyEmi: emi,
    totalRepayable: total,
    totalInterest: Math.max(0, total - principal),
  };
}

export const BankLoanView: React.FC<BankLoanViewProps> = ({
  user,
  token,
  wallet,
  t,
  onOpenAuth,
  onRefreshGlobal,
}) => {
  const [schemes, setSchemes] = useState<BankLoanScheme[]>([]);
  const [loans, setLoans] = useState<BankLoan[]>([]);
  const [eligibility, setEligibility] = useState<LoanEligibility | null>(null);

  const [selectedSchemeId, setSelectedSchemeId] = useState('sbi-kcc');
  const [amountInput, setAmountInput] = useState('50000');
  const [tenureMonths, setTenureMonths] = useState('12');
  const [purpose, setPurpose] = useState('Seeds, drip irrigation & harvest working capital');
  const [collateral, setCollateral] = useState('');
  const [creditToWallet, setCreditToWallet] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [repayingId, setRepayingId] = useState<number | null>(null);
  const [banner, setBanner] = useState('');
  const [error, setError] = useState('');
  const [showBranchMap, setShowBranchMap] = useState(false);

  const loadLoanData = async () => {
    try {
      if (token) {
        const res = await fetch('/api/loans', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok) {
          setSchemes(data.schemes || []);
          setLoans(data.loans || []);
          setEligibility(data.eligibility || null);
        }
      } else {
        const res = await fetch('/api/loans/schemes');
        const data = await res.json();
        if (res.ok) {
          setSchemes(data.schemes || []);
          setLoans([]);
          setEligibility(null);
        }
      }
    } catch {
      // keep existing state
    }
  };

  useEffect(() => {
    loadLoanData();
  }, [token]);

  // Pick a sensible default scheme matching the user's role
  useEffect(() => {
    if (schemes.length === 0) return;
    const current = schemes.find((s) => s.id === selectedSchemeId);
    if (user && current && !current.eligible_roles.includes(user.role)) {
      const matching = schemes.find((s) => s.eligible_roles.includes(user.role));
      if (matching) {
        setSelectedSchemeId(matching.id);
        setAmountInput(String(Math.max(matching.min_amount_inr, 50000)));
      }
    }
  }, [user, schemes, selectedSchemeId]);

  useEffect(() => {
    if (user && !collateral) {
      setCollateral(user.location || 'Agricultural land & produce lot');
    }
  }, [user, collateral]);

  const activeScheme = useMemo(
    () => schemes.find((s) => s.id === selectedSchemeId) || schemes[0] || null,
    [schemes, selectedSchemeId]
  );

  const numericAmount = Math.max(0, Number(amountInput) || 0);
  const numericTenure = Math.max(3, Math.round(Number(tenureMonths) || 12));

  const emiPreview = useMemo(() => {
    if (!activeScheme) return { monthlyEmi: 0, totalRepayable: 0, totalInterest: 0 };
    return calculateEmiPreview(numericAmount, activeScheme.interest_rate_pct, numericTenure);
  }, [numericAmount, numericTenure, activeScheme]);

  const isInstantSanction = Boolean(
    eligibility && numericAmount > 0 && numericAmount <= eligibility.instant_limit_inr
  );

  const handleApplyLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBanner('');

    if (!token || !user) {
      onOpenAuth();
      return;
    }
    if (!activeScheme) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/loans/apply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          scheme_id: activeScheme.id,
          amount_inr: numericAmount,
          tenure_months: numericTenure,
          purpose,
          crop_collateral: collateral,
          credit_to_wallet: creditToWallet,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit loan application.');
      }
      setBanner(data.message || 'Bank loan request processed.');
      await loadLoanData();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Loan application failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRepayLoan = async (loanId: number, amount?: number) => {
    if (!token) return;
    setError('');
    setBanner('');
    setRepayingId(loanId);
    try {
      const res = await fetch(`/api/loans/${loanId}/repay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(amount ? { amount_inr: amount } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Repayment failed.');
      }
      setBanner(
        data.loan.status === 'repaid'
          ? `Loan ${data.loan.reference_code} is now fully repaid.`
          : `EMI payment recorded for ${data.loan.reference_code}.`
      );
      await loadLoanData();
      onRefreshGlobal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Repayment error.');
    } finally {
      setRepayingId(null);
    }
  };

  const activeLoansCount = loans.filter((l) => l.status === 'disbursed').length;
  const totalOutstanding = loans
    .filter((l) => l.status === 'disbursed')
    .reduce((sum, l) => sum + Math.max(0, l.total_repayable_inr - l.amount_repaid_inr), 0);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#14231A] flex items-center gap-2">
            <Landmark className="h-6 w-6 text-[#15803D]" />
            {t.loans_title}
          </h2>
          <p className="text-xs text-[#4A5D50] mt-0.5">
            {t.loans_subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBranchMap((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#14231A] hover:border-[#15803D] self-start sm:self-auto"
        >
          <MapPin className="h-3.5 w-3.5 text-[#15803D]" />
          {showBranchMap ? 'Hide Nearby Bank Branches' : 'Find Nearby Agri Bank Branches'}
        </button>
      </div>

      {/* KPI & Eligibility Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Instant Sanction Limit</div>
          <div className="text-2xl font-bold font-mono-nums text-[#15803D] mt-1">
            {eligibility ? `₹${eligibility.instant_limit_inr.toLocaleString('en-IN')}` : 'Sign in to check'}
          </div>
          {eligibility && (
            <div className="text-[11px] text-[#4A5D50] mt-1 truncate" title={eligibility.basis}>
              {eligibility.basis}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">{t.wallet_balance}</div>
          <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">
            ₹{(wallet?.balance || 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#4A5D50] mt-1">Available for EMI repayment &amp; use</div>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Active Bank Loans</div>
          <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">{activeLoansCount}</div>
          <div className="text-[11px] text-[#4A5D50] mt-1">{loans.length} total applications</div>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Outstanding Repayable</div>
          <div className="text-2xl font-bold font-mono-nums text-amber-700 mt-1">
            ₹{Math.round(totalOutstanding).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#4A5D50] mt-1">Pay anytime from your wallet</div>
        </div>
      </div>

      {showBranchMap && (
        <MandiMapPanel defaultQuery="SBI Agriculture Bank & Gramin Bank Branch Karnataka" />
      )}

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {banner}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Partner Bank Schemes + Application Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Select Partner Bank & Scheme */}
        <div className="lg:col-span-5 space-y-3">
          <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#15803D]" />
            Partner Banks &amp; Loan Schemes
          </h3>
          <div className="space-y-3">
            {schemes.map((scheme) => {
              const isSelected = activeScheme?.id === scheme.id;
              const roleAllowed = !user || scheme.eligible_roles.includes(user.role);
              return (
                <button
                  key={scheme.id}
                  type="button"
                  onClick={() => {
                    setSelectedSchemeId(scheme.id);
                    const clamped = Math.min(
                      scheme.max_amount_inr,
                      Math.max(scheme.min_amount_inr, numericAmount || scheme.min_amount_inr)
                    );
                    setAmountInput(String(clamped));
                    if (numericTenure > scheme.max_tenure_months) {
                      setTenureMonths(String(scheme.max_tenure_months));
                    }
                  }}
                  className={`w-full text-left rounded-xl border p-4 transition-colors ${
                    isSelected
                      ? 'border-[#15803D] bg-emerald-50/50 ring-1 ring-[#15803D]/20'
                      : 'border-[#E2E8DF] bg-white hover:border-[#15803D]/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-[#15803D]">{scheme.bank_name}</div>
                      <div className="text-sm font-semibold text-[#14231A] mt-0.5">{scheme.scheme_name}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-nums text-[#15803D]">
                        {scheme.interest_rate_pct}% p.a.
                      </div>
                      <div className="text-[11px] font-mono-nums text-[#4A5D50]">
                        Up to ₹{(scheme.max_amount_inr / 100000).toFixed(1)}L
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[#4A5D50] mt-2 leading-relaxed">{scheme.highlights}</p>
                  <div className="mt-2 text-[11px] font-mono-nums text-[#4A5D50]">
                    Min ₹{scheme.min_amount_inr.toLocaleString('en-IN')} · Max {scheme.max_tenure_months} mo
                    {!roleAllowed && (
                      <span className="ml-2 font-sans font-semibold text-amber-700">
                        · Available for {scheme.eligible_roles.join('/')} accounts
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Application & Live EMI Calculator */}
        <form
          onSubmit={handleApplyLoan}
          className="lg:col-span-7 rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-5 self-start"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8DF] pb-3">
            <div>
              <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#15803D]" />
                Apply for Bank Loan &amp; EMI Calculator
              </h3>
              <p className="text-xs text-[#4A5D50] mt-0.5">
                {activeScheme ? `${activeScheme.bank_name} — ${activeScheme.scheme_name}` : 'Select a scheme'}
              </p>
            </div>
            {user && (
              <span
                className={`text-xs font-semibold ${
                  isInstantSanction ? 'text-[#15803D]' : 'text-amber-700'
                }`}
              >
                {isInstantSanction ? 'Instant Wallet Sanction' : 'Bank / Admin Review'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">
                Loan Amount (₹)
              </label>
              <input
                type="number"
                min={activeScheme?.min_amount_inr || 1000}
                max={activeScheme?.max_amount_inr || 2500000}
                step="any"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums focus:border-[#15803D] focus:outline-none"
                required
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[25000, 50000, 150000, 300000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmountInput(String(preset))}
                    className="rounded-md border border-[#E2E8DF] bg-[#F7F8F5] px-2 py-1 text-[11px] font-mono-nums font-medium hover:border-[#15803D]"
                  >
                    ₹{preset.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">
                Repayment Tenure (Months)
              </label>
              <input
                type="number"
                min="3"
                max={activeScheme?.max_tenure_months || 60}
                value={tenureMonths}
                onChange={(e) => setTenureMonths(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums focus:border-[#15803D] focus:outline-none"
                required
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[6, 12, 24, 36].map((mo) => (
                  <button
                    key={mo}
                    type="button"
                    onClick={() => setTenureMonths(String(Math.min(mo, activeScheme?.max_tenure_months || 60)))}
                    className="rounded-md border border-[#E2E8DF] bg-[#F7F8F5] px-2 py-1 text-[11px] font-mono-nums font-medium hover:border-[#15803D]"
                  >
                    {mo} mo
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Loan Purpose</label>
              <input
                type="text"
                maxLength={240}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g., Drip irrigation, seeds, harvest storage"
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">
                Collateral / Produce Lot / Land Reference
              </label>
              <input
                type="text"
                maxLength={160}
                value={collateral}
                onChange={(e) => setCollateral(e.target.value)}
                placeholder="e.g., 4 Acres Kolar + Tomato Lot #1"
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
              />
            </div>
          </div>

          {/* Live EMI Summary */}
          <div className="rounded-xl border border-[#E2E8DF] bg-[#F7F8F5] p-4 grid grid-cols-3 gap-4">
            <div>
              <div className="text-[11px] text-[#4A5D50]">Estimated Monthly EMI</div>
              <div className="text-lg font-bold font-mono-nums text-[#15803D] mt-0.5">
                ₹{emiPreview.monthlyEmi.toLocaleString('en-IN')}/mo
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#4A5D50]">Total Interest</div>
              <div className="text-lg font-bold font-mono-nums text-[#14231A] mt-0.5">
                ₹{emiPreview.totalInterest.toLocaleString('en-IN')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#4A5D50]">Total Repayable</div>
              <div className="text-lg font-bold font-mono-nums text-[#14231A] mt-0.5">
                ₹{emiPreview.totalRepayable.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#14231A] cursor-pointer">
            <input
              type="checkbox"
              checked={creditToWallet}
              onChange={(e) => setCreditToWallet(e.target.checked)}
              className="rounded border-[#E2E8DF] text-[#15803D] focus:ring-[#15803D]"
            />
            <span>
              Disburse sanctioned amount directly to my AgriConnect Wallet (instant credit for amounts up to{' '}
              <span className="font-mono-nums font-semibold">
                ₹{(eligibility?.instant_limit_inr || 50000).toLocaleString('en-IN')}
              </span>
              )
            </span>
          </label>

          {user ? (
            <button
              type="submit"
              disabled={submitting || !activeScheme}
              className="w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50 transition-colors"
            >
              {submitting
                ? 'Processing Bank Sanction...'
                : isInstantSanction
                  ? `Apply & Get Instant Sanction (₹${numericAmount.toLocaleString('en-IN')})`
                  : `Submit Loan Application (₹${numericAmount.toLocaleString('en-IN')})`}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full rounded-lg bg-[#14231A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors"
            >
              Sign In as Farmer or Buyer to Apply for Bank Loan
            </button>
          )}
        </form>
      </div>

      {/* Loan History & EMI Repayments */}
      {user && (
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#15803D]" />
                My Bank Loans &amp; Repayment Ledger
              </h3>
              <p className="text-xs text-[#4A5D50]">
                Track sanctioned credit, pending bank approvals, and pay EMIs directly from your wallet
              </p>
            </div>
            <span className="text-xs font-mono-nums text-[#4A5D50]">{loans.length} records</span>
          </div>

          {loans.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E2E8DF] bg-[#F7F8F5] p-8 text-center text-sm text-[#4A5D50]">
              No bank loan applications yet. Choose a partner bank scheme above to apply.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8DF]">
              {loans.map((loan) => {
                const remaining = Math.max(0, Math.round(loan.total_repayable_inr - loan.amount_repaid_inr));
                const progressPct =
                  loan.total_repayable_inr > 0
                    ? Math.min(100, Math.round((loan.amount_repaid_inr / loan.total_repayable_inr) * 100))
                    : 0;

                return (
                  <div key={loan.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                          loan.status === 'disbursed' || loan.status === 'repaid'
                            ? 'bg-emerald-50 text-[#15803D]'
                            : loan.status === 'pending'
                              ? 'bg-amber-50 text-amber-600'
                              : 'bg-red-50 text-red-600'
                        }`}
                      >
                        {loan.status === 'disbursed' || loan.status === 'repaid' ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : loan.status === 'pending' ? (
                          <Clock className="h-4 w-4" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                      </span>

                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-semibold text-[#14231A]">
                          {loan.bank_name} · {loan.scheme_name}
                        </div>
                        <div className="text-xs text-[#4A5D50]">
                          {loan.purpose} · Collateral: {loan.crop_collateral}
                        </div>
                        <div className="text-xs font-mono-nums text-[#4A5D50] flex flex-wrap items-center gap-1.5">
                          <span>{loan.reference_code}</span>
                          <span>·</span>
                          <span>{loan.interest_rate_pct}% p.a.</span>
                          <span>·</span>
                          <span>{loan.tenure_months} mo</span>
                          <span>·</span>
                          <span
                            className={`font-sans font-semibold ${
                              loan.status === 'disbursed' || loan.status === 'repaid'
                                ? 'text-[#15803D]'
                                : loan.status === 'pending'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {loan.status === 'disbursed'
                              ? 'Disbursed & Active'
                              : loan.status === 'repaid'
                                ? 'Fully Repaid'
                                : loan.status === 'pending'
                                  ? 'Pending Bank Review'
                                  : 'Declined'}
                          </span>
                        </div>
                        {(loan.status === 'disbursed' || loan.status === 'repaid') && (
                          <div className="pt-1 max-w-sm">
                            <div className="h-1.5 w-full rounded-full bg-[#EEF2EA] overflow-hidden">
                              <div
                                className="h-full bg-[#15803D] transition-all"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                            <div className="text-[11px] font-mono-nums text-[#4A5D50] mt-1">
                              Repaid ₹{Math.round(loan.amount_repaid_inr).toLocaleString('en-IN')} / ₹
                              {Math.round(loan.total_repayable_inr).toLocaleString('en-IN')} ({progressPct}%)
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="text-right font-mono-nums">
                        <div className="text-sm font-bold text-[#14231A]">
                          ₹{loan.amount_inr.toLocaleString('en-IN')}
                        </div>
                        <div className="text-xs text-[#4A5D50]">
                          EMI ₹{loan.monthly_emi_inr.toLocaleString('en-IN')}/mo
                        </div>
                      </div>

                      {loan.status === 'disbursed' && remaining > 0 && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={repayingId === loan.id}
                            onClick={() => handleRepayLoan(loan.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#15803D] bg-white px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-emerald-50 disabled:opacity-50"
                          >
                            <WalletIcon className="h-3.5 w-3.5" />
                            Pay 1 EMI
                          </button>
                          <button
                            type="button"
                            disabled={repayingId === loan.id}
                            onClick={() => handleRepayLoan(loan.id, remaining)}
                            className="rounded-lg bg-[#14231A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
                          >
                            Settle ₹{remaining.toLocaleString('en-IN')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
