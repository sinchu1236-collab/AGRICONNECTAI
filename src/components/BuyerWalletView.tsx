import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  PlusCircle,
  QrCode,
  Wallet as WalletIcon,
  XCircle,
} from 'lucide-react';
import type { TranslationDict } from '../i18n/languages';
import type { Bid, DealTransaction, User, Wallet, WalletTransaction } from '../types';
import { MandiMapPanel } from './MandiMapPanel';
import { WalletQrModal } from './WalletQrModal';

interface BuyerWalletViewProps {
  token: string;
  user?: User | null;
  linkedUpiId?: string;
  t: TranslationDict;
  onEnterRoom: (listingId: number) => void;
  onWalletUpdated: () => void;
}

export const BuyerWalletView: React.FC<BuyerWalletViewProps> = ({
  token,
  user,
  linkedUpiId,
  t,
  onEnterRoom,
  onWalletUpdated,
}) => {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [myBids, setMyBids] = useState<Bid[]>([]);
  const [deals, setDeals] = useState<DealTransaction[]>([]);
  const [lowAlert, setLowAlert] = useState(false);
  const [addAmount, setAddAmount] = useState('50000');
  const [message, setMessage] = useState('');
  const [activeReceipt, setActiveReceipt] = useState<DealTransaction | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [showKioskMap, setShowKioskMap] = useState(false);

  const loadBuyer = async () => {
    const res = await fetch('/api/buyer/dashboard', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setWallet(data.wallet);
      setWalletTxs(data.walletTransactions || []);
      setMyBids(data.myBids || []);
      setDeals(data.deals || []);
      setLowAlert(Boolean(data.lowBalanceAlert));
    }
  };

  useEffect(() => {
    loadBuyer();
  }, [token]);

  const handleAddFunds = async (amount: number) => {
    setMessage('');
    const res = await fetch('/api/wallet/add-funds', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ amount }),
    });
    const data = await res.json();
    if (res.ok) {
      setMessage(`Sandbox credit ₹${amount.toLocaleString('en-IN')} added (${data.reference_id}).`);
      await loadBuyer();
      onWalletUpdated();
    } else {
      setMessage(data.error || 'Top-up failed');
    }
  };

  return (
    <div className="space-y-8">
      {lowAlert && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-red-900">
            <AlertTriangle className="h-5 w-5 text-red-600 shrink-0" />
            <span>{t.wallet_low_alert}</span>
          </div>
          <button
            onClick={() => handleAddFunds(50000)}
            className="rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 whitespace-nowrap"
          >
            Quick Top-Up +₹50,000
          </button>
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {message}
        </div>
      )}

      {/* Wallet & Sandbox Top-up */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-[#4A5D50]">{t.wallet_balance}</div>
              <div className="text-3xl font-bold font-mono-nums text-[#14231A] mt-1">
                ₹{(wallet?.balance || 0).toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-[#4A5D50] mt-1 font-mono-nums">
                Low-balance threshold: ₹{(wallet?.low_balance_threshold || 15000).toLocaleString('en-IN')}
              </div>
            </div>
            <WalletIcon className="h-8 w-8 text-[#15803D]" />
          </div>

          <div className="pt-4 border-t border-[#E2E8DF] space-y-3">
            <div className="text-xs font-semibold text-[#14231A]">{t.wallet_add_funds}</div>
            <div className="flex flex-wrap gap-2">
              {[25000, 50000, 100000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleAddFunds(amt)}
                  className="rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3 py-1.5 text-xs font-mono-nums font-medium hover:border-[#15803D]"
                >
                  +₹{amt.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min="100"
                value={addAmount}
                onChange={(e) => setAddAmount(e.target.value)}
                className="flex-1 rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums"
              />
              <button
                onClick={() => handleAddFunds(Number(addAmount))}
                className="rounded-lg bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
              >
                <PlusCircle className="inline h-3.5 w-3.5 mr-1" />
                Add Funds
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#15803D] bg-emerald-50/70 px-3.5 py-2 text-xs font-semibold text-[#15803D] hover:bg-emerald-100/70 transition-colors"
              >
                <QrCode className="h-3.5 w-3.5" />
                Generate QR Code
              </button>
              <button
                type="button"
                onClick={() => setShowKioskMap((v) => !v)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3.5 py-2 text-xs font-semibold text-[#14231A] hover:border-[#15803D] transition-colors"
              >
                <MapPin className="h-3.5 w-3.5 text-[#15803D]" />
                {showKioskMap ? 'Hide Kiosk Map' : 'Nearby Cash-In Kiosks'}
              </button>
            </div>
          </div>
        </div>

        {/* Active & Past Bids */}
        <div className="lg:col-span-7 rounded-xl border border-[#E2E8DF] bg-white p-6">
          <h3 className="text-base font-semibold text-[#14231A] mb-4">My Live & Recent Bids</h3>
          {myBids.length === 0 ? (
            <p className="text-sm text-[#4A5D50]">No bids placed yet. Open any crop lot to bid.</p>
          ) : (
            <div className="divide-y divide-[#E2E8DF] max-h-72 overflow-y-auto">
              {myBids.map((b) => (
                <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {b.status === 'accepted' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#15803D] shrink-0 mt-0.5" aria-label="Accepted" />
                    ) : b.status === 'active' ? (
                      <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-label="Active" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-label="Outbid or Declined" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#14231A]">
                        {b.crop_name} · {b.quantity_quintals} Qtl ({b.location})
                      </div>
                      <div className="text-xs text-[#4A5D50]">
                        <span
                          className={`font-semibold ${
                            b.status === 'accepted'
                              ? 'text-[#15803D]'
                              : b.status === 'active'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {b.status === 'accepted'
                            ? 'Accepted'
                            : b.status === 'active'
                              ? 'Pending Farmer Review'
                              : b.status === 'outbid'
                                ? 'Outbid'
                                : 'Declined'}
                        </span>{' '}
                        · Current High ₹{(b.current_highest_bid || 0).toLocaleString('en-IN')}/qtl
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-mono-nums">
                      <div className="text-sm font-bold text-[#14231A]">₹{b.amount_per_quintal}/qtl</div>
                      <div className="text-xs text-[#4A5D50]">₹{b.total_amount.toLocaleString('en-IN')}</div>
                    </div>
                    <button
                      onClick={() => onEnterRoom(b.listing_id)}
                      className="rounded-lg border border-[#E2E8DF] px-3 py-1.5 text-xs font-semibold hover:border-[#15803D]"
                    >
                      Room
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showKioskMap && (
        <MandiMapPanel defaultQuery="APMC Cash-In Kiosk & CSC Center Karnataka" />
      )}

      {/* Wallet Ledger & Deal Receipts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-[#14231A]">Prepaid Wallet Ledger</h3>
            <span className="text-xs font-mono-nums text-[#4A5D50]">{walletTxs.length} entries</span>
          </div>
          {walletTxs.length === 0 ? (
            <p className="text-sm text-[#4A5D50]">No wallet transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#E2E8DF] max-h-72 overflow-y-auto">
              {walletTxs.map((tx) => {
                const status = tx.status || 'completed';
                const statusIconStyles =
                  status === 'completed'
                    ? 'bg-emerald-50 text-[#15803D]'
                    : status === 'pending'
                      ? 'bg-amber-50 text-amber-600'
                      : 'bg-red-50 text-red-600';
                const statusTextStyles =
                  status === 'completed'
                    ? 'text-[#15803D]'
                    : status === 'pending'
                      ? 'text-amber-700'
                      : 'text-red-700';

                return (
                  <div
                    key={tx.id}
                    className={`py-3 flex items-center justify-between gap-3 ${
                      status === 'pending' ? 'bg-amber-50/25 -mx-2 px-2 rounded-lg' : ''
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${statusIconStyles}`}
                        aria-label={
                          status === 'completed'
                            ? 'Completed'
                            : status === 'pending'
                              ? 'Pending'
                              : 'Failed'
                        }
                      >
                        {status === 'completed' ? (
                          <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
                        ) : status === 'pending' ? (
                          <Clock className="h-4 w-4 text-amber-600" />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-600" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm text-[#14231A] truncate">{tx.description}</div>
                        <div className="text-xs font-mono-nums text-[#4A5D50] flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span>{tx.reference_id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{new Date(tx.created_at + 'Z').toLocaleDateString()}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-sans font-medium ${statusTextStyles}`}>
                            {status === 'completed'
                              ? 'Completed'
                              : status === 'pending'
                                ? 'Pending'
                                : 'Failed'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div
                      className={`text-sm font-bold font-mono-nums shrink-0 ${
                        status === 'pending'
                          ? 'text-amber-700'
                          : tx.type === 'debit'
                            ? 'text-red-700'
                            : 'text-[#15803D]'
                      }`}
                    >
                      {tx.type === 'debit' ? '-' : '+'}₹{tx.amount.toLocaleString('en-IN')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-[#14231A]">Purchased Produce & Receipts</h3>
            <span className="text-xs font-mono-nums text-[#4A5D50]">{deals.length} settled</span>
          </div>
          {deals.length === 0 ? (
            <p className="text-sm text-[#4A5D50]">No settled deals yet.</p>
          ) : (
            <div className="divide-y divide-[#E2E8DF]">
              {deals.map((d) => (
                <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2
                      className="h-4 w-4 text-[#15803D] shrink-0 mt-0.5"
                      aria-label="Settled"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#14231A]">
                        {d.crop_name} · {d.quantity_quintals} Qtl (Farmer: {d.farmer_name})
                      </div>
                      <div className="text-xs font-mono-nums text-[#4A5D50] mt-0.5">
                        {d.receipt_code} · ₹{d.total_amount.toLocaleString('en-IN')} ·{' '}
                        <span className="font-sans font-medium text-[#15803D]">Settled</span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setActiveReceipt(d)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8DF] px-3 py-1.5 text-xs font-semibold hover:bg-[#F7F8F5] shrink-0"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Receipt
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {activeReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8DF] pb-3">
              <div>
                <h4 className="text-base font-bold text-[#14231A]">AgriConnect Digital Receipt</h4>
                <p className="text-xs font-mono-nums text-[#4A5D50]">{activeReceipt.receipt_code}</p>
              </div>
              <button onClick={() => setActiveReceipt(null)} className="text-xs font-semibold text-[#4A5D50]">
                Close
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#4A5D50]">Crop</span>
                <span className="font-medium">{activeReceipt.crop_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4A5D50]">Farmer</span>
                <span className="font-medium">{activeReceipt.farmer_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4A5D50]">Quantity</span>
                <span className="font-mono-nums">{activeReceipt.quantity_quintals} Quintals</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4A5D50]">Hammer Price</span>
                <span className="font-mono-nums">₹{activeReceipt.price_per_quintal.toLocaleString('en-IN')}/qtl</span>
              </div>
              <div className="flex justify-between border-t border-[#E2E8DF] pt-2 font-bold">
                <span>Total Settled</span>
                <span className="font-mono-nums text-[#15803D]">
                  ₹{activeReceipt.total_amount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
      <WalletQrModal
        isOpen={qrOpen}
        onClose={() => setQrOpen(false)}
        token={token}
        userName={user?.name || 'Buyer Account'}
        userId={user?.id || wallet?.user_id || 2}
        roleLabel="Buyer"
        initialAmount={Math.max(100, Number(addAmount) || 50000)}
        linkedUpiId={linkedUpiId}
        onSuccess={async (msg) => {
          setMessage(msg);
          await loadBuyer();
          onWalletUpdated();
        }}
      />
    </div>
  );
};
