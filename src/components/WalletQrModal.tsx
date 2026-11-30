import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, QrCode, RefreshCw, Smartphone, Store, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

interface WalletQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string;
  userName: string;
  userId: number;
  roleLabel: string;
  initialAmount?: number;
  linkedUpiId?: string;
  onSuccess: (message: string) => void;
}

const PRESET_AMOUNTS = [500, 2000, 10000, 50000];

function makeQrRef(): string {
  return `O2O-QR-${Date.now().toString().slice(-6)}`;
}

export const WalletQrModal: React.FC<WalletQrModalProps> = ({
  isOpen,
  onClose,
  token,
  userName,
  userId,
  roleLabel,
  initialAmount,
  linkedUpiId,
  onSuccess,
}) => {
  const [channel, setChannel] = useState<'qr_kiosk' | 'qr_upi'>('qr_kiosk');
  const [amount, setAmount] = useState<string>(String(initialAmount && initialAmount > 0 ? initialAmount : 2000));
  const [qrRef, setQrRef] = useState<string>(makeQrRef);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setError('');
      setQrRef(makeQrRef());
      if (initialAmount && initialAmount > 0) {
        setAmount(String(initialAmount));
      }
    }
  }, [isOpen, initialAmount]);

  const numericAmount = Math.max(0, Number(amount) || 0);

  const upiPayload = useMemo(() => {
    const note =
      channel === 'qr_kiosk'
        ? `AgriConnect Kiosk Cash-In (${roleLabel} #${userId})`
        : `AgriConnect Wallet TopUp (${userName})`;
    const params = new URLSearchParams({
      pa: linkedUpiId && linkedUpiId.includes('@') ? linkedUpiId : 'agriconnect.mandi@icici',
      pn: userName || 'AgriConnect AI',
      am: String(numericAmount > 0 ? numericAmount : 1000),
      cu: 'INR',
      tr: qrRef,
      tn: note,
    });
    return `upi://pay?${params.toString()}`;
  }, [channel, linkedUpiId, numericAmount, qrRef, roleLabel, userId, userName]);

  if (!isOpen) return null;

  const handleConfirmQrDeposit = async () => {
    setError('');
    if (numericAmount <= 0 || numericAmount > 5000000) {
      setError('Enter a valid deposit amount between ₹1 and ₹50,00,000.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/wallet/add-funds', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amount: numericAmount,
          channel,
          qr_reference: qrRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not verify QR deposit.');
      }

      const channelLabel =
        channel === 'qr_kiosk' ? 'APMC Kiosk / Agent Cash-In' : 'UPI QR Scan';
      onSuccess(
        `₹${numericAmount.toLocaleString('en-IN')} credited via ${channelLabel} (Ref: ${data.reference_id}).`
      );
      setQrRef(makeQrRef());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process QR deposit.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#E2E8DF] bg-white shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8DF] flex items-center justify-between bg-[#F7F8F5]">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-[#15803D]" />
            <div>
              <h3 className="text-base font-bold text-[#14231A]">
                Offline-to-Online Wallet QR Onboarding
              </h3>
              <p className="text-xs text-[#4A5D50]">
                {userName} · {roleLabel} Settlement / Prepaid Account
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR modal"
            className="rounded-lg p-1.5 text-[#4A5D50] hover:bg-white hover:text-[#14231A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Channel Switcher */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setChannel('qr_kiosk')}
              className={`rounded-xl border p-3 text-left transition-colors ${
                channel === 'qr_kiosk'
                  ? 'border-[#15803D] bg-emerald-50/70'
                  : 'border-[#E2E8DF] bg-white hover:bg-[#F7F8F5]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#14231A]">
                <Store className="h-4 w-4 text-[#15803D]" />
                APMC Kiosk Cash-In
              </div>
              <p className="text-[11px] text-[#4A5D50] mt-1">
                Deposit cash at village CSC / APMC desk; agent scans QR to credit wallet.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setChannel('qr_upi')}
              className={`rounded-xl border p-3 text-left transition-colors ${
                channel === 'qr_upi'
                  ? 'border-[#15803D] bg-emerald-50/70'
                  : 'border-[#E2E8DF] bg-white hover:bg-[#F7F8F5]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#14231A]">
                <Smartphone className="h-4 w-4 text-[#15803D]" />
                Direct UPI QR Scan
              </div>
              <p className="text-[11px] text-[#4A5D50] mt-1">
                Scan dynamic BHIM / PhonePe / GPay QR to fund digital wallet instantly.
              </p>
            </button>
          </div>

          {/* Amount Presets & Input */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#14231A]">
                Deposit Amount (₹)
              </label>
              <button
                type="button"
                onClick={() => setQrRef(makeQrRef())}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline"
              >
                <RefreshCw className="h-3 w-3" />
                New QR Ref
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESET_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmount(String(amt))}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-mono-nums font-semibold transition-colors ${
                    Number(amount) === amt
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#E2E8DF] bg-[#F7F8F5] text-[#14231A] hover:border-[#15803D]'
                  }`}
                >
                  ₹{amt.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
            <input
              type="number"
              min="1"
              max="5000000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8DF] px-3.5 py-2 text-sm font-mono-nums focus:border-[#15803D] focus:outline-none"
              placeholder="Enter custom INR amount"
            />
          </div>

          {/* Generated Dynamic QR Card */}
          <div className="rounded-xl border border-[#E2E8DF] bg-[#F7F8F5] p-4 flex flex-col sm:flex-row items-center gap-5">
            <div className="rounded-xl border border-[#E2E8DF] bg-white p-3 shrink-0">
              <QRCodeSVG value={upiPayload} size={164} level="M" includeMargin={false} />
            </div>
            <div className="space-y-2 text-xs flex-1 min-w-0">
              <div className="font-semibold text-[#14231A]">
                {channel === 'qr_kiosk'
                  ? 'Show this QR to APMC Cash-In Agent'
                  : 'Scan with any UPI App'}
              </div>
              <div className="text-[#4A5D50] space-y-1">
                <div>
                  Reference:{' '}
                  <span className="font-mono-nums font-semibold text-[#14231A]">{qrRef}</span>
                </div>
                <div>
                  Amount:{' '}
                  <span className="font-mono-nums font-semibold text-[#15803D]">
                    ₹{numericAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              <div className="rounded-lg border border-[#E2E8DF] bg-white p-2 font-mono text-[10px] text-[#4A5D50] break-all">
                {upiPayload}
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E2E8DF] px-4 py-2 text-xs font-semibold text-[#4A5D50] hover:bg-[#F7F8F5]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || numericAmount <= 0}
              onClick={handleConfirmQrDeposit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? 'Verifying QR Settlement...' : 'Simulate Scan & Verify Deposit'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
