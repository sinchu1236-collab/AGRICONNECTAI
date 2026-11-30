import React, { useEffect, useState } from 'react';
import { X, ShieldCheck, Smartphone, UserCheck } from 'lucide-react';
import { SCHEDULED_LANGUAGES } from '../i18n/languages';
import type { User } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  currentLangCode?: string;
  onClose: () => void;
  onSuccess: (token: string, user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, currentLangCode, onClose, onSuccess }) => {
  const [tab, setTab] = useState<'demo' | 'otp' | 'farmer' | 'buyer'>('demo');
  const [demoUsers, setDemoUsers] = useState<User[]>([]);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [demoOtpBanner, setDemoOtpBanner] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  // Registration fields
  const [name, setName] = useState('');
  const [location, setLocation] = useState('Kolar, Karnataka');
  const [language, setLanguage] = useState(currentLangCode || 'en');
  const [farmSize, setFarmSize] = useState('4');
  const [primaryCrops, setPrimaryCrops] = useState('Tomato, Onion');
  const [businessName, setBusinessName] = useState('');
  const [gstNumber, setGstNumber] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (currentLangCode) {
      setLanguage(currentLangCode);
    }
    fetch('/api/auth/demo-users')
      .then((r) => r.json())
      .then((data) => setDemoUsers(data.users || []))
      .catch(() => {});
  }, [isOpen, currentLangCode]);

  if (!isOpen) return null;

  const handleDemoLogin = async (userPhone: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: userPhone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      onSuccess(data.token, data.user);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send OTP');
      setOtpSent(true);
      setDemoOtpBanner(data.demo_otp || '');
      setOtp(data.demo_otp || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to request OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid OTP');
      onSuccess(data.token, data.user);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register-farmer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          language,
          location,
          farm_size_acres: Number(farmSize),
          primary_crops: primaryCrops,
          otp: otp || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed');
      onSuccess(data.token, data.user);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterBuyer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register-buyer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          business_name: businessName,
          gst_number: gstNumber,
          location,
          language,
          otp: otp || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Buyer registration failed');
      onSuccess(data.token, data.user);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-xl border border-[#E2E8DF] bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8DF] px-6 py-4 bg-[#EEF2EA]">
          <div>
            <h2 className="text-lg font-semibold text-[#14231A]">AgriConnect AI Access</h2>
            <p className="text-xs text-[#4A5D50]">Free farmer signup · Verified buyer wallets · OTP & JWT auth</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-[#4A5D50] hover:bg-white hover:text-[#14231A] transition-colors"
            aria-label="Close sign in dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-[#E2E8DF] px-6 py-2.5 flex flex-wrap gap-1.5 bg-[#F7F8F5]">
          {(
            [
              ['demo', 'Quick Demo Users'],
              ['otp', 'Mobile OTP Login'],
              ['farmer', 'Free Farmer Signup'],
              ['buyer', 'Buyer Signup'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setTab(key);
                setError('');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'bg-[#14231A] text-white'
                  : 'text-[#4A5D50] hover:bg-white hover:text-[#14231A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {tab === 'demo' && (
            <div className="space-y-3">
              <p className="text-sm text-[#4A5D50]">
                Switch roles instantly to test the end-to-end live bidding flow (1 Farmer, 3 Buyers, 1 Admin).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {demoUsers.map((u) => (
                  <button
                    key={u.id}
                    disabled={loading}
                    onClick={() => handleDemoLogin(u.phone)}
                    className="flex flex-col items-start justify-between rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] p-3.5 text-left hover:border-[#15803D] hover:bg-emerald-50/40 transition-colors"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-sm font-semibold text-[#14231A]">{u.name}</span>
                      <span className="text-xs font-medium uppercase tracking-wide text-[#15803D]">{u.role}</span>
                    </div>
                    <div className="mt-1 text-xs text-[#4A5D50]">
                      {u.business_name ? `${u.business_name} · ` : ''}
                      {u.location}
                    </div>
                    <div className="mt-2 flex w-full items-center justify-between text-xs font-mono-nums text-[#4A5D50]">
                      <span>{u.phone}</span>
                      {typeof u.wallet_balance === 'number' && (
                        <span>Wallet ₹{u.wallet_balance.toLocaleString('en-IN')}</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4A5D50] mb-1">Registered Mobile Number</label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="flex-1 rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={handleRequestOtp}
                    disabled={loading || phone.replace(/\D/g, '').length < 10}
                    className="rounded-lg bg-[#EEF2EA] px-4 py-2 text-xs font-semibold text-[#14231A] hover:bg-[#E2E8DF] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Smartphone className="inline h-3.5 w-3.5 mr-1" />
                    Send OTP
                  </button>
                </div>
              </div>

              {demoOtpBanner && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  Demo Mode OTP (also printed in server console):{' '}
                  <span className="font-mono-nums font-bold text-sm">{demoOtpBanner}</span>
                </div>
              )}

              {otpSent && (
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Enter 6-Digit OTP</label>
                  <input
                    type="text"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="6-digit OTP"
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums focus:border-[#15803D] focus:outline-none"
                    required
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !otpSent}
                className="w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
              >
                <ShieldCheck className="inline h-4 w-4 mr-1.5" />
                Verify OTP & Sign In
              </button>
            </form>
          )}

          {tab === 'farmer' && (
            <form onSubmit={handleRegisterFarmer} className="space-y-3.5">
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-900">
                100% free farmer onboarding · Instant +150 reward points upon signup.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Full Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Basavaraj Patil"
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Mobile Number</label>
                  <div className="flex gap-1.5">
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="flex-1 rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                      required
                    />
                    <button
                      type="button"
                      onClick={handleRequestOtp}
                      className="rounded-lg border border-[#E2E8DF] px-2.5 text-xs font-medium hover:bg-[#F7F8F5] whitespace-nowrap"
                    >
                      Get OTP
                    </button>
                  </div>
                </div>
              </div>

              {demoOtpBanner && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Demo OTP: <span className="font-mono-nums font-bold">{demoOtpBanner}</span>
                  <input
                    type="text"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    placeholder="OTP"
                    className="ml-3 w-24 rounded border border-amber-300 bg-white px-2 py-0.5 font-mono-nums"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Preferred Language (22 Scheduled)</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm bg-white"
                  >
                    {SCHEDULED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeName} ({l.name})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Village / District</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Farm Size (Acres)</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={farmSize}
                    onChange={(e) => setFarmSize(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Primary Crops</label>
                  <input
                    type="text"
                    value={primaryCrops}
                    onChange={(e) => setPrimaryCrops(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534]"
              >
                <UserCheck className="inline h-4 w-4 mr-1.5" />
                Register Free & Claim 150 Points
              </button>
            </form>
          )}

          {tab === 'buyer' && (
            <form onSubmit={handleRegisterBuyer} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Contact Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Karthik Shetty"
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Business / Mandi Firm</label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Sahyadri Produce Co."
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">City / Market</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Preferred Language (22 Scheduled)</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm bg-white"
                  >
                    {SCHEDULED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.nativeName} ({l.name})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">GST Number (Optional)</label>
                  <input
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    placeholder="29XXXXX0000X1Z5"
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#14231A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1f3628]"
              >
                Create Buyer Account (₹1,00,000 Sandbox Credit)
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
