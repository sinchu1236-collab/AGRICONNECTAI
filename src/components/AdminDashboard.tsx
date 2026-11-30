import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import type { BankLoan, Bid, DealTransaction, Listing, User } from '../types';

interface AdminDashboardProps {
  token: string;
}

interface AdminOverview {
  stats: {
    total_users: number;
    total_listings: number;
    open_listings: number;
    total_bids: number;
    total_transactions: number;
    total_gmv_inr: number;
  };
  users: User[];
  listings: Listing[];
  bids: Array<Bid & { crop_name: string }>;
  transactions: DealTransaction[];
  loans?: BankLoan[];
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ token }) => {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'users' | 'listings' | 'bids' | 'transactions' | 'loans'>('users');
  const [error, setError] = useState('');
  const [processingLoanId, setProcessingLoanId] = useState<number | null>(null);

  const loadOverview = () => {
    fetch('/api/admin/overview', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Failed to load admin console');
        setData(json);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Error'));
  };

  useEffect(() => {
    loadOverview();
  }, [token]);

  const handleLoanDecision = async (loanId: number, decision: 'disburse' | 'reject') => {
    setProcessingLoanId(loanId);
    try {
      const res = await fetch(`/api/admin/loans/${loanId}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        loadOverview();
      }
    } finally {
      setProcessingLoanId(null);
    }
  };

  if (error) {
    return <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">{error}</div>;
  }
  if (!data) {
    return <div className="rounded-xl border border-[#E2E8DF] bg-white p-12 text-center text-sm text-[#4A5D50]">Loading APMC Admin Console...</div>;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-[#14231A] flex items-center gap-2">
            <Shield className="h-5 w-5 text-[#15803D]" />
            APMC Admin Operations Console
          </h2>
          <p className="text-xs text-[#4A5D50]">Live oversight of registered accounts, active auctions, bids, and wallet settlements</p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Registered Users</div>
          <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">{data.stats.total_users}</div>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Listings (Open / Total)</div>
          <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">
            {data.stats.open_listings} / {data.stats.total_listings}
          </div>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Total Bids Logged</div>
          <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">{data.stats.total_bids}</div>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Settled GMV</div>
          <div className="text-2xl font-bold font-mono-nums text-[#15803D] mt-1">
            ₹{data.stats.total_gmv_inr.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Tabbed Tables */}
      <div className="rounded-xl border border-[#E2E8DF] bg-white overflow-hidden">
        <div className="border-b border-[#E2E8DF] px-6 py-3 flex gap-2 bg-[#F7F8F5]">
          {(
            [
              ['users', `Users (${data.users.length})`],
              ['listings', `Listings (${data.listings.length})`],
              ['bids', `Bids (${data.bids.length})`],
              ['transactions', `Transactions (${data.transactions.length})`],
              ['loans', `Bank Loans (${data.loans?.length || 0})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === key ? 'bg-[#14231A] text-white' : 'text-[#4A5D50] hover:bg-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {tab === 'users' && (
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8F5] text-xs text-[#4A5D50] border-b border-[#E2E8DF]">
                <tr>
                  <th className="text-left px-6 py-3">Name</th>
                  <th className="text-left px-6 py-3">Phone</th>
                  <th className="text-left px-6 py-3">Role</th>
                  <th className="text-left px-6 py-3">Location</th>
                  <th className="text-right px-6 py-3">Wallet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8DF]">
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-6 py-3 font-medium">{u.name}</td>
                    <td className="px-6 py-3 font-mono-nums">{u.phone}</td>
                    <td className="px-6 py-3 uppercase text-xs font-semibold text-[#15803D]">{u.role}</td>
                    <td className="px-6 py-3 text-[#4A5D50]">{u.location}</td>
                    <td className="px-6 py-3 text-right font-mono-nums">
                      ₹{(u.wallet_balance || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'listings' && (
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8F5] text-xs text-[#4A5D50] border-b border-[#E2E8DF]">
                <tr>
                  <th className="text-left px-6 py-3">Crop</th>
                  <th className="text-left px-6 py-3">Farmer</th>
                  <th className="text-right px-6 py-3">Qty (Qtl)</th>
                  <th className="text-right px-6 py-3">Reserve</th>
                  <th className="text-right px-6 py-3">Highest Bid</th>
                  <th className="text-left px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8DF]">
                {data.listings.map((l) => (
                  <tr key={l.id}>
                    <td className="px-6 py-3 font-medium">{l.crop_name} ({l.variety})</td>
                    <td className="px-6 py-3">{l.farmer_name}</td>
                    <td className="px-6 py-3 text-right font-mono-nums">{l.quantity_quintals}</td>
                    <td className="px-6 py-3 text-right font-mono-nums">₹{l.min_price_per_quintal}</td>
                    <td className="px-6 py-3 text-right font-mono-nums font-semibold text-[#15803D]">
                      ₹{l.current_highest_bid}
                    </td>
                    <td className="px-6 py-3 uppercase text-xs font-semibold">{l.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'bids' && (
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8F5] text-xs text-[#4A5D50] border-b border-[#E2E8DF]">
                <tr>
                  <th className="text-left px-6 py-3">Buyer</th>
                  <th className="text-left px-6 py-3">Crop</th>
                  <th className="text-right px-6 py-3">Rate (₹/qtl)</th>
                  <th className="text-right px-6 py-3">Total Value</th>
                  <th className="text-left px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8DF]">
                {data.bids.map((b) => (
                  <tr key={b.id}>
                    <td className="px-6 py-3 font-medium">{b.buyer_name}</td>
                    <td className="px-6 py-3">{b.crop_name}</td>
                    <td className="px-6 py-3 text-right font-mono-nums">₹{b.amount_per_quintal}</td>
                    <td className="px-6 py-3 text-right font-mono-nums">₹{b.total_amount.toLocaleString('en-IN')}</td>
                    <td className="px-6 py-3 uppercase text-xs font-semibold">{b.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'transactions' && (
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8F5] text-xs text-[#4A5D50] border-b border-[#E2E8DF]">
                <tr>
                  <th className="text-left px-6 py-3">Receipt</th>
                  <th className="text-left px-6 py-3">Crop</th>
                  <th className="text-left px-6 py-3">Farmer → Buyer</th>
                  <th className="text-right px-6 py-3">Qty</th>
                  <th className="text-right px-6 py-3">Settled Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8DF]">
                {data.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-6 py-3 font-mono-nums text-xs">{tx.receipt_code}</td>
                    <td className="px-6 py-3 font-medium">{tx.crop_name}</td>
                    <td className="px-6 py-3">{tx.farmer_name} → {tx.buyer_name}</td>
                    <td className="px-6 py-3 text-right font-mono-nums">{tx.quantity_quintals} Qtl</td>
                    <td className="px-6 py-3 text-right font-mono-nums font-bold text-[#15803D]">
                      ₹{tx.total_amount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'loans' && (
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8F5] text-xs text-[#4A5D50] border-b border-[#E2E8DF]">
                <tr>
                  <th className="text-left px-6 py-3">Ref</th>
                  <th className="text-left px-6 py-3">Applicant</th>
                  <th className="text-left px-6 py-3">Bank &amp; Scheme</th>
                  <th className="text-right px-6 py-3">Amount</th>
                  <th className="text-left px-6 py-3">Status</th>
                  <th className="text-right px-6 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8DF]">
                {(data.loans || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-xs text-[#4A5D50]">
                      No bank loan applications submitted yet.
                    </td>
                  </tr>
                ) : (
                  (data.loans || []).map((ln) => (
                    <tr key={ln.id}>
                      <td className="px-6 py-3 font-mono-nums text-xs">{ln.reference_code}</td>
                      <td className="px-6 py-3">
                        <div className="font-medium">{ln.applicant_name || `User #${ln.user_id}`}</div>
                        <div className="text-xs uppercase text-[#4A5D50]">{ln.applicant_role}</div>
                      </td>
                      <td className="px-6 py-3">
                        <div className="font-medium">{ln.bank_name}</div>
                        <div className="text-xs text-[#4A5D50]">{ln.scheme_name}</div>
                      </td>
                      <td className="px-6 py-3 text-right font-mono-nums font-bold text-[#14231A]">
                        ₹{ln.amount_inr.toLocaleString('en-IN')}
                      </td>
                      <td className="px-6 py-3 uppercase text-xs font-semibold">{ln.status}</td>
                      <td className="px-6 py-3 text-right">
                        {ln.status === 'pending' ? (
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              disabled={processingLoanId === ln.id}
                              onClick={() => handleLoanDecision(ln.id, 'disburse')}
                              className="rounded-md bg-[#15803D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                            >
                              Sanction
                            </button>
                            <button
                              type="button"
                              disabled={processingLoanId === ln.id}
                              onClick={() => handleLoanDecision(ln.id, 'reject')}
                              className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#4A5D50]">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
