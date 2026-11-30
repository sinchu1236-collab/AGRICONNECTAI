import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  Link2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Unlink,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { SCHEDULED_LANGUAGES, type TranslationDict } from '../i18n/languages';
import type { BuyerProfile, FarmerProfile, QrProfile, User } from '../types';

interface ProfileQrViewProps {
  token: string;
  user: User;
  t: TranslationDict;
  activeLangCode: string;
  onLanguageChange: (code: string) => void;
  onProfileSaved: () => void;
}

export const ProfileQrView: React.FC<ProfileQrViewProps> = ({
  token,
  user,
  t,
  activeLangCode,
  onLanguageChange,
  onProfileSaved,
}) => {
  const [name, setName] = useState(user.name);
  const [location, setLocation] = useState(user.location || '');
  const [language, setLanguage] = useState(activeLangCode || user.language || 'en');

  // Farmer fields
  const [farmSize, setFarmSize] = useState('3');
  const [primaryCrops, setPrimaryCrops] = useState('Tomato, Onion');
  const [profileCompleted, setProfileCompleted] = useState(1);

  // Buyer fields
  const [businessName, setBusinessName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [preferredCrops, setPreferredCrops] = useState('');

  // QR linking fields
  const [upiId, setUpiId] = useState('');
  const [qrLabel, setQrLabel] = useState('');
  const [qrPayload, setQrPayload] = useState('');
  const [qrImageData, setQrImageData] = useState('');
  const [qrLinked, setQrLinked] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState('');
  const [error, setError] = useState('');

  const qrImageInputRef = useRef<HTMLInputElement>(null);
  const svgContainerRef = useRef<HTMLDivElement>(null);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        const u: User = data.user;
        const fp: FarmerProfile | null = data.farmerProfile;
        const bp: BuyerProfile | null = data.buyerProfile;
        const qp: QrProfile | null = data.qrProfile;

        setName(u.name);
        setLocation(u.location || '');
        setLanguage(u.language || 'en');

        if (fp) {
          setFarmSize(String(fp.farm_size_acres || 2.5));
          setPrimaryCrops(fp.primary_crops || '');
          setProfileCompleted(fp.profile_completed);
        }
        if (bp) {
          setBusinessName(bp.business_name || '');
          setGstNumber(bp.gst_number || '');
          setPreferredCrops(bp.preferred_crops || '');
        }
        if (qp) {
          setUpiId(qp.upi_id || fp?.upi_id || '');
          setQrLabel(qp.qr_label || `${u.name} Settlement QR`);
          setQrPayload(qp.qr_code_payload || '');
          setQrImageData(qp.qr_image_data || '');
          setQrLinked(Boolean(qp.qr_linked));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [token]);

  useEffect(() => {
    if (activeLangCode) {
      setLanguage(activeLangCode);
    }
  }, [activeLangCode]);

  const saveProfileAndQr = async (overrides?: {
    upi_id?: string;
    qr_label?: string;
    qr_code_payload?: string;
    qr_image_data?: string;
  }) => {
    setSaving(true);
    setError('');
    setBanner('');

    const nextUpi = overrides?.upi_id !== undefined ? overrides.upi_id : upiId;
    const nextLabel = overrides?.qr_label !== undefined ? overrides.qr_label : qrLabel;
    const nextPayload = overrides?.qr_code_payload !== undefined ? overrides.qr_code_payload : qrPayload;
    const nextImage = overrides?.qr_image_data !== undefined ? overrides.qr_image_data : qrImageData;

    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          location,
          language,
          farm_size_acres: Number(farmSize),
          primary_crops: primaryCrops,
          business_name: businessName,
          gst_number: gstNumber,
          preferred_crops: preferredCrops,
          upi_id: nextUpi,
          qr_label: nextLabel,
          qr_code_payload: nextPayload,
          qr_image_data: nextImage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save profile.');
      }

      const qp: QrProfile = data.qrProfile;
      setUpiId(qp.upi_id || '');
      setQrLabel(qp.qr_label || '');
      setQrPayload(qp.qr_code_payload || '');
      setQrImageData(qp.qr_image_data || '');
      setQrLinked(Boolean(qp.qr_linked));
      if (data.farmerProfile) {
        setProfileCompleted(data.farmerProfile.profile_completed);
      }

      setBanner(
        data.bonus_points > 0
          ? `Profile saved & QR linked! Earned +${data.bonus_points} reward points.`
          : qp.qr_linked
            ? 'Profile saved and QR code linked successfully.'
            : 'Profile details saved.'
      );
      if (language && language !== activeLangCode) {
        onLanguageChange(language);
      }
      onProfileSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleLinkUpiQr = async () => {
    const cleanUpi = upiId.trim();
    if (!cleanUpi || !cleanUpi.includes('@')) {
      setError('Enter a valid UPI ID (for example: name@sbi or farm@okicici) to generate & link your UPI QR.');
      return;
    }
    const payload = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(name || user.name)}&cu=INR&tn=${encodeURIComponent('AgriConnect Verified Settlement')}`;
    const label = qrLabel.trim() || `${cleanUpi} UPI QR`;
    setQrPayload(payload);
    setQrLabel(label);
    await saveProfileAndQr({
      upi_id: cleanUpi,
      qr_label: label,
      qr_code_payload: payload,
    });
  };

  const handleLinkAgriConnectQr = async () => {
    const payload = `agriconnect://wallet/link?uid=${user.id}&phone=${encodeURIComponent(user.phone)}&role=${user.role}&name=${encodeURIComponent(name || user.name)}`;
    const label = qrLabel.trim() || `AgriConnect ${user.role.toUpperCase()} ID QR`;
    setQrPayload(payload);
    setQrLabel(label);
    await saveProfileAndQr({
      qr_label: label,
      qr_code_payload: payload,
    });
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a PNG, JPG, or WebP QR code image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = async () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        const dataUrl = ctx
          ? (() => {
              ctx.drawImage(img, 0, 0, width, height);
              return canvas.toDataURL('image/jpeg', 0.86);
            })()
          : (reader.result as string);
        setQrImageData(dataUrl);
        await saveProfileAndQr({ qr_image_data: dataUrl });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleUnlinkQr = async () => {
    setSaving(true);
    setError('');
    setBanner('');
    try {
      const res = await fetch('/api/profile/unlink-qr', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setQrPayload('');
        setQrImageData('');
        setQrLinked(false);
        setBanner('Linked QR code removed from profile.');
        onProfileSaved();
      } else {
        setError(data.error || 'Could not unlink QR.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadSvgQr = () => {
    const svg = svgContainerRef.current?.querySelector('svg');
    if (!svg) return;
    const serializer = new XMLSerializer();
    const svgBlob = new Blob([serializer.serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agriconnect-qr-${user.phone}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-[#E2E8DF] bg-white p-12 text-center text-sm text-[#4A5D50]">
        Loading Profile &amp; QR Setup...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#14231A] flex items-center gap-2">
            <UserIcon className="h-6 w-6 text-[#15803D]" />
            {t.profile_title}
          </h2>
          <p className="text-xs text-[#4A5D50] mt-0.5">
            {t.profile_subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          {qrLinked ? (
            <span className="inline-flex items-center gap-1.5 text-[#15803D]">
              <CheckCircle2 className="h-4 w-4" />
              QR Code Linked
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-700">
              <Clock className="h-4 w-4" />
              QR Not Linked Yet
            </span>
          )}
        </div>
      </div>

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Profile Setup Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveProfileAndQr();
          }}
          className="lg:col-span-6 rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-4 self-start"
        >
          <div className="flex items-center justify-between border-b border-[#E2E8DF] pb-3">
            <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#15803D]" />
              Account Profile ({user.role.toUpperCase()})
            </h3>
            {user.role === 'farmer' && profileCompleted === 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                <Award className="h-3.5 w-3.5" />
                +100 pts on completion
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Verified Mobile</label>
              <input
                type="text"
                value={user.phone}
                disabled
                className="w-full rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3 py-2 text-sm font-mono-nums text-[#4A5D50]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Location / APMC Mandi</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Preferred Language</label>
              <select
                value={language}
                onChange={(e) => {
                  const next = e.target.value;
                  setLanguage(next);
                  onLanguageChange(next);
                }}
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm bg-white"
              >
                {SCHEDULED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} ({l.name})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {user.role === 'farmer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E2E8DF]">
              <div>
                <label className="block text-xs font-medium text-[#4A5D50] mb-1">Farm Size (Acres)</label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={farmSize}
                  onChange={(e) => setFarmSize(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A5D50] mb-1">Primary Crops</label>
                <input
                  type="text"
                  value={primaryCrops}
                  onChange={(e) => setPrimaryCrops(e.target.value)}
                  placeholder="Tomato, Onion, Cotton..."
                  className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          {user.role === 'buyer' && (
            <div className="space-y-3 pt-2 border-t border-[#E2E8DF]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">Business / Firm Name</label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A5D50] mb-1">GSTIN (Optional)</label>
                  <input
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4A5D50] mb-1">Preferred Produce Categories</label>
                <input
                  type="text"
                  value={preferredCrops}
                  onChange={(e) => setPreferredCrops(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50 transition-colors"
          >
            {saving ? 'Saving Profile...' : t.profile_save_btn}
          </button>
        </form>

        {/* Right Column: QR Code Setup & Linking */}
        <div className="lg:col-span-6 rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E2E8DF] pb-3">
            <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
              <QrCode className="h-4 w-4 text-[#15803D]" />
              {t.profile_qr_title}
            </h3>
            {qrLinked && (
              <button
                type="button"
                onClick={handleUnlinkQr}
                disabled={saving}
                className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                Unlink QR
              </button>
            )}
          </div>

          {/* Step 1: Link UPI ID QR */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-[#14231A]">
              1. Link UPI Payment QR Code
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="Enter UPI ID (e.g., name@sbi)"
                className="rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums"
              />
              <input
                type="text"
                value={qrLabel}
                onChange={(e) => setQrLabel(e.target.value)}
                placeholder="QR Label (e.g., SBI Kisan QR)"
                className="rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleLinkUpiQr}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
              >
                <Link2 className="h-3.5 w-3.5" />
                Generate &amp; Link UPI QR
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleLinkAgriConnectQr}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3.5 py-2 text-xs font-semibold text-[#14231A] hover:border-[#15803D] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#15803D]" />
                Generate AgriConnect Profile QR
              </button>
            </div>
          </div>

          {/* Step 2: Upload Bank / GPay / PhonePe QR Image or Paste Custom QR String */}
          <div className="pt-3 border-t border-[#E2E8DF] space-y-2.5">
            <label className="block text-xs font-semibold text-[#14231A]">
              2. Or Upload Your Existing Bank / UPI QR Sticker
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => qrImageInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#14231A] hover:border-[#15803D]"
              >
                <Upload className="h-3.5 w-3.5 text-[#15803D]" />
                Upload QR Image (PNG / JPG)
              </button>
              {qrImageData && (
                <button
                  type="button"
                  onClick={() => {
                    setQrImageData('');
                    saveProfileAndQr({ qr_image_data: '' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#4A5D50] hover:text-red-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Remove uploaded image
                </button>
              )}
              <input
                ref={qrImageInputRef}
                type="file"
                accept="image/*"
                onChange={handleQrImageUpload}
                className="hidden"
              />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={qrPayload}
                onChange={(e) => setQrPayload(e.target.value)}
                placeholder="Or paste QR link payload (e.g., upi://pay?pa=...)"
                className="flex-1 rounded-lg border border-[#E2E8DF] px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                disabled={saving || !qrPayload.trim()}
                onClick={() => saveProfileAndQr({ qr_code_payload: qrPayload.trim() })}
                className="rounded-lg border border-[#15803D] px-3 py-2 text-xs font-semibold text-[#15803D] hover:bg-emerald-50 disabled:opacity-50"
              >
                Link Payload
              </button>
            </div>
          </div>

          {/* Linked QR Preview Card */}
          <div className="rounded-xl border border-[#E2E8DF] bg-[#F7F8F5] p-4">
            {qrLinked && (qrPayload || qrImageData) ? (
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div
                  ref={svgContainerRef}
                  className="rounded-xl border border-[#E2E8DF] bg-white p-3 shrink-0"
                >
                  {qrImageData ? (
                    <img
                      src={qrImageData}
                      alt="Linked payment QR code"
                      className="h-36 w-36 object-contain"
                    />
                  ) : (
                    <QRCodeSVG value={qrPayload} size={144} level="M" includeMargin={false} />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                  <div className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4" />
                    Active Linked QR Code
                  </div>
                  <div className="text-sm font-bold text-[#14231A] truncate">
                    {qrLabel || `${name} QR`}
                  </div>
                  {upiId && (
                    <div className="text-[#4A5D50] font-mono-nums">
                      UPI ID: <span className="font-semibold text-[#14231A]">{upiId}</span>
                    </div>
                  )}
                  {qrPayload && (
                    <div className="rounded-md border border-[#E2E8DF] bg-white p-2 font-mono text-[10px] text-[#4A5D50] break-all">
                      {qrPayload}
                    </div>
                  )}
                  {!qrImageData && qrPayload && (
                    <button
                      type="button"
                      onClick={handleDownloadSvgQr}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#14231A] hover:border-[#15803D] mt-1"
                    >
                      <Download className="h-3.5 w-3.5 text-[#15803D]" />
                      Download QR Sticker (SVG)
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-6 text-center space-y-1.5">
                <QrCode className="h-8 w-8 text-[#4A5D50] mx-auto" />
                <div className="text-sm font-medium text-[#14231A]">No QR code linked yet</div>
                <p className="text-xs text-[#4A5D50]">
                  Enter your UPI ID, generate an AgriConnect Profile QR, or upload your bank QR sticker above.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
