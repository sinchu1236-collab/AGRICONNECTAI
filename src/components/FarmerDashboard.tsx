import React, { useEffect, useRef, useState } from 'react';
import { Award, Camera, CheckCircle2, Image as ImageIcon, Plus, QrCode, Sprout, Upload, X } from 'lucide-react';
import type { TranslationDict } from '../i18n/languages';
import type { DealTransaction, Listing, User, Wallet } from '../types';
import { WalletQrModal } from './WalletQrModal';

interface FarmerDashboardProps {
  token: string;
  user: User;
  t: TranslationDict;
  onEnterRoom: (listingId: number) => void;
  onRefreshGlobal: () => void;
}

const IMAGE_PRESETS = [
  { label: 'Tomato Harvest Crate', url: '/src/assets/images/crop_tomato_crate_1796034882349.jpg' },
  { label: 'Red Onion Jute Sacks', url: '/src/assets/images/crop_onion_sacks_1796034881279.jpg' },
  { label: 'Golden Paddy Basket', url: '/src/assets/images/crop_paddy_rice_1796034882603.jpg' },
  { label: 'Turmeric & Finger Millet', url: '/src/assets/images/crop_turmeric_ragi_1796034883119.jpg' },
];

export const FarmerDashboard: React.FC<FarmerDashboardProps> = ({
  token,
  user,
  t,
  onEnterRoom,
  onRefreshGlobal,
}) => {
  const [listings, setListings] = useState<Listing[]>([]);
  const [deals, setDeals] = useState<DealTransaction[]>([]);
  const [points, setPoints] = useState(0);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [profileCompleted, setProfileCompleted] = useState(1);
  const [upiId, setUpiId] = useState('');
  const [farmSize, setFarmSize] = useState('4');
  const [primaryCrops, setPrimaryCrops] = useState('Tomato, Onion');

  // Create listing form (starts empty for custom entry)
  const [cropName, setCropName] = useState('');
  const [variety, setVariety] = useState('');
  const [quantity, setQuantity] = useState('');
  const [quality, setQuality] = useState('');
  const [harvestDate, setHarvestDate] = useState('');
  const [location, setLocation] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const loadDashboard = async () => {
    const res = await fetch('/api/farmer/dashboard', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setListings(data.listings || []);
      setDeals(data.deals || []);
      setPoints(data.points || 0);
      setWallet(data.wallet || null);
      if (data.profile) {
        setProfileCompleted(data.profile.profile_completed);
        setUpiId(data.profile.upi_id || '');
        setFarmSize(String(data.profile.farm_size_acres || 3));
        setPrimaryCrops(data.profile.primary_crops || '');
      }
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [token]);

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setBanner('');
    try {
      const res = await fetch('/api/listings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          crop_name: cropName,
          variety,
          quantity_quintals: Number(quantity),
          quality_grade: quality,
          harvest_date: harvestDate,
          location,
          image_url: imageUrl,
          min_price_per_quintal: Number(minPrice),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create listing');
      setBanner(`Listing created! Buyers can now bid live. (+${data.points_awarded} reward points added)`);
      setCropName('');
      setVariety('');
      setQuantity('');
      setQuality('');
      setHarvestDate('');
      setLocation('');
      setMinPrice('');
      setImageUrl('');
      setUploadedFileName('');
      setPhotoError('');
      await loadDashboard();
      onRefreshGlobal();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Error creating listing');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/farmers/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        farm_size_acres: Number(farmSize),
        primary_crops: primaryCrops,
        upi_id: upiId,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setBanner(
        data.bonus_points > 0
          ? `Profile verified! Earned +${data.bonus_points} reward points.`
          : 'Farm profile updated.'
      );
      loadDashboard();
    }
  };

  const processImageFile = (file: File) => {
    setPhotoError('');
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a valid image file (JPG, PNG, or WebP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawDataUrl = reader.result;

      // Resize large camera photos cleanly so uploads stay fast and lightweight
      const img = new Image();
      img.onload = () => {
        const maxDim = 1200;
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
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          setImageUrl(canvas.toDataURL('image/jpeg', 0.84));
        } else {
          setImageUrl(rawDataUrl);
        }
        setUploadedFileName(file.name);
      };
      img.onerror = () => {
        setImageUrl(rawDataUrl);
        setUploadedFileName(file.name);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processImageFile(file);
    e.target.value = '';
  };

  const handlePhotoDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingPhoto(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processImageFile(file);
  };

  return (
    <div className="space-y-8">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Active Crop Lots</div>
          <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">
            {listings.filter((l) => l.status === 'open').length}
          </div>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">Completed Deals</div>
          <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">{deals.length}</div>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5 flex flex-col justify-between gap-2">
          <div>
            <div className="text-xs text-[#4A5D50]">Settlement Wallet</div>
            <div className="text-2xl font-bold font-mono-nums text-[#15803D] mt-1">
              ₹{(wallet?.balance || 0).toLocaleString('en-IN')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3 py-1.5 text-xs font-semibold text-[#14231A] hover:border-[#15803D] transition-colors"
          >
            <QrCode className="h-3.5 w-3.5 text-[#15803D]" />
            Add Funds via QR (O2O)
          </button>
        </div>
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
          <div className="text-xs text-[#4A5D50]">{t.farmer_points}</div>
          <div className="text-2xl font-bold font-mono-nums text-amber-700 mt-1">{points} pts</div>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {banner}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Create Crop Listing */}
        <form
          onSubmit={handleCreateListing}
          className="lg:col-span-5 rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-4 self-start"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#14231A] flex items-center gap-2">
              <Plus className="h-4 w-4 text-[#15803D]" />
              {t.farmer_new_listing}
            </h2>
            <span className="text-xs font-medium text-[#15803D]">+75 pts</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Crop (Any Type)</label>
              <input
                type="text"
                list="crop-suggestions"
                value={cropName}
                onChange={(e) => setCropName(e.target.value)}
                placeholder="e.g., Tomato, Cotton, Mango..."
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm bg-white"
                required
              />
              <datalist id="crop-suggestions">
                <option value="Tomato" />
                <option value="Onion" />
                <option value="Paddy" />
                <option value="Turmeric" />
                <option value="Ragi" />
                <option value="Cotton" />
                <option value="Dry Chilli" />
                <option value="Potato" />
                <option value="Maize" />
                <option value="Sugarcane" />
                <option value="Banana" />
                <option value="Mango" />
                <option value="Groundnut" />
                <option value="Coffee" />
                <option value="Cardamom" />
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Variety</label>
              <input
                type="text"
                value={variety}
                onChange={(e) => setVariety(e.target.value)}
                placeholder="e.g., Nattu Hybrid"
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Quantity (Quintals)</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="e.g., 30"
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Quality Grade</label>
              <input
                type="text"
                list="quality-suggestions"
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
                placeholder="e.g., Grade A, Organic"
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm bg-white"
                required
              />
              <datalist id="quality-suggestions">
                <option value="Grade A" />
                <option value="Export Quality" />
                <option value="Organic" />
                <option value="Grade B" />
                <option value="Fair Average Quality (FAQ)" />
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Min Reserve (₹/qtl)</label>
              <input
                type="number"
                min="1"
                step="any"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="e.g., 2200"
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A5D50] mb-1">Harvest Date</label>
              <input
                type="date"
                value={harvestDate}
                onChange={(e) => setHarvestDate(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4A5D50] mb-1">Farm / Mandi Location</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Kolar, Karnataka"
              className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm"
              required
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-[#4A5D50]">
                Crop Photo (Upload, Camera, URL, or Preset)
              </label>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setImageUrl('');
                    setUploadedFileName('');
                    setPhotoError('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#4A5D50] hover:text-red-700"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear photo
                </button>
              )}
            </div>

            {/* Live Preview + Drag-and-Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingPhoto(true);
              }}
              onDragLeave={() => setIsDraggingPhoto(false)}
              onDrop={handlePhotoDrop}
              className={`rounded-xl border border-dashed p-3 transition-colors flex items-center gap-3.5 ${
                isDraggingPhoto
                  ? 'border-[#15803D] bg-emerald-50/70'
                  : 'border-[#E2E8DF] bg-[#F7F8F5]'
              }`}
            >
              <div className="h-20 w-24 rounded-lg border border-[#E2E8DF] bg-white overflow-hidden shrink-0 flex items-center justify-center">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={cropName || 'Crop preview'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImageIcon className="h-6 w-6 text-[#4A5D50]" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="text-xs text-[#4A5D50] truncate">
                  {uploadedFileName
                    ? `Uploaded: ${uploadedFileName}`
                    : !imageUrl
                      ? 'No photo selected yet — upload, capture, or pick a preset'
                      : IMAGE_PRESETS.some((p) => p.url === imageUrl)
                        ? 'Preset photo selected'
                        : 'Custom image URL attached'}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#E2E8DF] px-3 py-1.5 text-xs font-semibold text-[#14231A] hover:border-[#15803D] transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#15803D]" />
                    Upload Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-[#E2E8DF] px-3 py-1.5 text-xs font-semibold text-[#14231A] hover:border-[#15803D] transition-colors"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#15803D]" />
                    Take Photo
                  </button>
                </div>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageUpload}
              className="hidden"
            />

            {photoError && <p className="text-xs text-red-700">{photoError}</p>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={IMAGE_PRESETS.some((p) => p.url === imageUrl) ? imageUrl : ''}
                onChange={(e) => {
                  setImageUrl(e.target.value);
                  setUploadedFileName('');
                  setPhotoError('');
                }}
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-xs bg-white"
              >
                <option value="">Select preset photo (optional)...</option>
                {IMAGE_PRESETS.map((p) => (
                  <option key={p.url} value={p.url}>
                    Preset: {p.label}
                  </option>
                ))}
              </select>
              <input
                type="url"
                value={imageUrl.startsWith('data:') ? '' : imageUrl}
                onChange={(e) => {
                  setUploadedFileName('');
                  setPhotoError('');
                  setImageUrl(e.target.value);
                }}
                placeholder="Or paste crop image URL..."
                className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
          >
            {submitting ? 'Publishing...' : 'Publish Free Crop Listing'}
          </button>
        </form>

        {/* Right: My Listings + Profile Bonus + Completed Deals */}
        <div className="lg:col-span-7 space-y-6">
          {profileCompleted === 0 && (
            <form
              onSubmit={handleCompleteProfile}
              className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#14231A] flex items-center gap-2">
                  <Award className="h-4 w-4 text-amber-700" />
                  Complete Farm Profile (+100 Reward Points)
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  value={farmSize}
                  onChange={(e) => setFarmSize(e.target.value)}
                  placeholder="Acres"
                  className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  value={primaryCrops}
                  onChange={(e) => setPrimaryCrops(e.target.value)}
                  placeholder="Primary crops"
                  className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="UPI ID for payouts"
                  className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-sm"
                  required
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-amber-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
              >
                Verify & Claim +100 Points
              </button>
            </form>
          )}

          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
            <h3 className="text-base font-semibold text-[#14231A] mb-4 flex items-center gap-2">
              <Sprout className="h-4 w-4 text-[#15803D]" />
              My Crop Listings & Live Bids
            </h3>
            {listings.length === 0 ? (
              <p className="text-sm text-[#4A5D50] py-4">No listings yet. Publish your first harvest on the left.</p>
            ) : (
              <div className="divide-y divide-[#E2E8DF]">
                {listings.map((l) => (
                  <div key={l.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[#14231A]">
                        {l.crop_name} ({l.variety}) · {l.quantity_quintals} Qtl
                      </div>
                      <div className="text-xs text-[#4A5D50]">
                        Reserve ₹{l.min_price_per_quintal}/qtl ·{' '}
                        {l.current_highest_bid > 0
                          ? `Highest Bid ₹${l.current_highest_bid}/qtl (${l.highest_bidder_name})`
                          : 'No bids yet'}{' '}
                        · {l.status.toUpperCase()}
                      </div>
                    </div>
                    <button
                      onClick={() => onEnterRoom(l.id)}
                      className="rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3.5 py-1.5 text-xs font-semibold text-[#14231A] hover:border-[#15803D] whitespace-nowrap shrink-0"
                    >
                      {l.status === 'open' ? 'Open Auction Console' : 'View Deal'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
            <h3 className="text-base font-semibold text-[#14231A] mb-4 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
              Completed Sales & Receipts
            </h3>
            {deals.length === 0 ? (
              <p className="text-sm text-[#4A5D50]">Accept a live bid to close your first sale.</p>
            ) : (
              <div className="divide-y divide-[#E2E8DF]">
                {deals.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-[#14231A]">
                        {d.crop_name} · {d.quantity_quintals} Qtl to {d.business_name || d.buyer_name}
                      </div>
                      <div className="text-xs text-[#4A5D50] font-mono-nums">
                        {d.receipt_code} · ₹{d.price_per_quintal.toLocaleString('en-IN')}/qtl
                      </div>
                    </div>
                    <div className="text-sm font-bold font-mono-nums text-[#15803D]">
                      +₹{d.total_amount.toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <WalletQrModal
        isOpen={qrOpen}
        onClose={() => setQrOpen(false)}
        token={token}
        userName={user.name}
        userId={user.id}
        roleLabel="Farmer"
        linkedUpiId={upiId}
        onSuccess={async (msg) => {
          setBanner(msg);
          await loadDashboard();
          onRefreshGlobal();
        }}
      />
    </div>
  );
};
