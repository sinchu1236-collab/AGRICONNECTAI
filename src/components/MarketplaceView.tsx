import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, Search, Sprout, UserCheck, Users } from 'lucide-react';
import type { TranslationDict } from '../i18n/languages';
import type { Listing, User } from '../types';

interface MarketplaceViewProps {
  listings: Listing[];
  user: User | null;
  t: TranslationDict;
  onEnterRoom: (listingId: number) => void;
  onOpenFarmerCreate: () => void;
  onOpenAuth: () => void;
}

const QUALITY_OPTIONS = ['', 'Grade A', 'Export Quality', 'Organic', 'Grade B'];

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  listings,
  user,
  t,
  onEnterRoom,
  onOpenFarmerCreate,
  onOpenAuth,
}) => {
  const [cropFilter, setCropFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [qualityFilter, setQualityFilter] = useState('');
  const [minQty, setMinQty] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'sold'>('all');

  const filtered = useMemo(() => {
    return listings.filter((item) => {
      if (cropFilter && !item.crop_name.toLowerCase().includes(cropFilter.toLowerCase())) return false;
      if (locationFilter && !item.location.toLowerCase().includes(locationFilter.toLowerCase())) return false;
      if (qualityFilter && item.quality_grade !== qualityFilter) return false;
      if (minQty && item.quantity_quintals < Number(minQty)) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [listings, cropFilter, locationFilter, qualityFilter, minQty, statusFilter]);

  const isFarmer = user?.role === 'farmer';
  const myFarmerListings = useMemo(
    () => (isFarmer && user ? filtered.filter((item) => item.farmer_id === user.id) : []),
    [filtered, isFarmer, user]
  );
  const otherFarmerListings = useMemo(
    () => (isFarmer && user ? filtered.filter((item) => item.farmer_id !== user.id) : filtered),
    [filtered, isFarmer, user]
  );

  const openCount = listings.filter((l) => l.status === 'open').length;

  const resetFilters = () => {
    setCropFilter('');
    setLocationFilter('');
    setQualityFilter('');
    setMinQty('');
    setStatusFilter('all');
  };

  const renderListingCard = (item: Listing, isOwnLot: boolean) => {
    const effectivePrice =
      item.current_highest_bid > 0 ? item.current_highest_bid : item.min_price_per_quintal;
    const isOpen = item.status === 'open';

    return (
      <article
        key={item.id}
        className={`group rounded-xl border bg-white overflow-hidden transition-transform duration-150 hover:-translate-y-0.5 flex flex-col ${
          isOwnLot ? 'border-[#15803D]/50 ring-1 ring-[#15803D]/15' : 'border-[#E2E8DF]'
        }`}
      >
        <div className="relative aspect-[4/3] bg-[#EEF2EA] overflow-hidden">
          {item.image_url ? (
            <img
              src={item.image_url}
              alt={`${item.crop_name} — ${item.variety}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full flex flex-col items-center justify-center text-[#4A5D50]">
              <Sprout className="h-8 w-8 mb-1" />
              <span className="text-xs font-medium">{item.crop_name}</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end justify-between p-4 text-white">
            <span className="text-xs font-medium">
              {item.quality_grade} · {item.quantity_quintals} {t.quintals}
            </span>
            <span className="text-xs font-semibold">
              {isOwnLot ? `Your Lot · ${isOpen ? t.status_open : t.status_sold}` : isOpen ? t.status_open : t.status_sold}
            </span>
          </div>
        </div>

        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs text-[#4A5D50]">
              {isOwnLot ? 'Listed by You' : item.farmer_name} · {item.location}
            </div>
            <h3 className="text-lg font-semibold text-[#14231A] mt-0.5">
              {item.crop_name} — {item.variety}
            </h3>
            <div className="text-xs text-[#4A5D50] mt-1">Harvested {item.harvest_date}</div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#E2E8DF]">
            <div>
              <div className="text-xs text-[#4A5D50]">{t.min_price}</div>
              <div className="text-sm font-semibold font-mono-nums text-[#14231A]">
                ₹{item.min_price_per_quintal.toLocaleString('en-IN')}/qtl
              </div>
            </div>
            <div>
              <div className="text-xs text-[#4A5D50]">
                {item.current_highest_bid > 0 ? t.highest_bid : t.marketplace_starting_ask}
              </div>
              <div className="text-sm font-bold font-mono-nums text-[#15803D]">
                ₹{effectivePrice.toLocaleString('en-IN')}/qtl
              </div>
            </div>
          </div>

          <button
            onClick={() => onEnterRoom(item.id)}
            className={`w-full rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
              isOpen
                ? isOwnLot
                  ? 'bg-[#15803D] text-white hover:bg-[#166534]'
                  : 'bg-[#14231A] text-white hover:bg-[#15803D]'
                : 'bg-[#EEF2EA] text-[#14231A] hover:bg-[#E2E8DF]'
            }`}
          >
            {isOpen
              ? isOwnLot
                ? `${t.marketplace_manage_bids} (${item.bid_count || 0})`
                : `${t.marketplace_enter_room} (${item.bid_count || 0})`
              : t.marketplace_view_receipt}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-10">
      {/* Split Storefront Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch rounded-xl border border-[#E2E8DF] bg-white overflow-hidden">
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-[#15803D]">{t.hero_kicker}</p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#14231A] text-balance leading-[1.12]">
              {t.hero_title}
            </h1>
            <p className="text-base text-[#4A5D50] max-w-xl leading-relaxed">{t.hero_subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isFarmer ? (
              <button
                onClick={onOpenFarmerCreate}
                className="px-5 py-2.5 rounded-lg bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
              >
                {t.hero_cta_list}
              </button>
            ) : (
              <button
                onClick={() => {
                  const firstOpen = listings.find((l) => l.status === 'open');
                  if (firstOpen) onEnterRoom(firstOpen.id);
                  else onOpenAuth();
                }}
                className="px-5 py-2.5 rounded-lg bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
              >
                {t.hero_cta_browse}
                <ArrowRight className="inline ml-1.5 h-4 w-4" />
              </button>
            )}
            {!user && (
              <button
                onClick={onOpenAuth}
                className="px-5 py-2.5 rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] text-[#14231A] text-sm font-medium hover:bg-[#EEF2EA] transition-colors whitespace-nowrap shrink-0"
              >
                {t.quick_demo_title}
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4 pt-5 border-t border-[#E2E8DF]">
            <div>
              <div className="text-xl font-bold font-mono-nums text-[#14231A]">{openCount}</div>
              <div className="text-xs text-[#4A5D50]">{t.marketplace_active_lots}</div>
            </div>
            <div>
              <div className="text-xl font-bold font-mono-nums text-[#14231A]">0%</div>
              <div className="text-xs text-[#4A5D50]">{t.marketplace_listing_fee}</div>
            </div>
            <div>
              <div className="text-xl font-bold font-mono-nums text-[#14231A]">22</div>
              <div className="text-xs text-[#4A5D50]">{t.marketplace_languages_count}</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[260px] bg-[#EEF2EA]">
          <img
            src="/src/assets/images/hero_indian_mandi_1796034884730.jpg"
            alt="Agricultural produce trading yard in Karnataka"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-6">
            <div className="text-white">
              <div className="text-xs text-emerald-200 font-medium">Agmarknet-Grounded Exchange</div>
              <div className="text-sm font-semibold mt-0.5">Kolar · Hubballi · Mandya · Bengaluru APMCs</div>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Filter Toolbar */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[#14231A]">
              {isFarmer ? t.marketplace_farmer_view : t.marketplace_orderbook}
            </h2>
            <p className="text-xs text-[#4A5D50]">
              {isFarmer
                ? 'Track bids on the crops you added and compare lots listed by other farmers'
                : 'Select any open crop lot to enter its real-time Socket.IO bidding room'}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#EEF2EA] rounded-lg self-start">
            {(['all', 'open', 'sold'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st ? 'bg-white text-[#14231A] shadow-xs' : 'text-[#4A5D50] hover:text-[#14231A]'
                }`}
              >
                {st === 'all' ? t.marketplace_all_lots : st === 'open' ? t.status_open : t.status_sold}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-[#E2E8DF] bg-white p-4">
          <div className="relative">
            <Search className="h-4 w-4 text-[#4A5D50] absolute left-3 top-2.5" />
            <input
              type="text"
              value={cropFilter}
              onChange={(e) => setCropFilter(e.target.value)}
              placeholder={t.filter_crop}
              className="w-full rounded-lg border border-[#E2E8DF] pl-9 pr-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
            />
          </div>
          <input
            type="text"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            placeholder={t.filter_location}
            className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm focus:border-[#15803D] focus:outline-none"
          />
          <select
            value={qualityFilter}
            onChange={(e) => setQualityFilter(e.target.value)}
            className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm bg-white focus:border-[#15803D] focus:outline-none"
          >
            {QUALITY_OPTIONS.map((q) => (
              <option key={q} value={q}>
                {q || t.filter_quality}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0"
            value={minQty}
            onChange={(e) => setMinQty(e.target.value)}
            placeholder={t.filter_min_qty}
            className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2 text-sm font-mono-nums focus:border-[#15803D] focus:outline-none"
          />
        </div>

        {isFarmer ? (
          <div className="space-y-8">
            {/* Interface 1: Crop Lots Added by This Farmer */}
            <div className="rounded-xl border border-[#E2E8DF] bg-white p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8DF] pb-4">
                <div className="flex items-start gap-2.5">
                  <UserCheck className="h-5 w-5 text-[#15803D] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-base font-semibold text-[#14231A]">
                      {t.marketplace_your_lots} ({myFarmerListings.length})
                    </h3>
                    <p className="text-xs text-[#4A5D50]">
                      Lots you published for buyers to bid on — open any lot to review or accept live bids
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenFarmerCreate}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] transition-colors self-start sm:self-auto whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.marketplace_add_crop}
                </button>
              </div>

              {myFarmerListings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E2E8DF] bg-[#F7F8F5] p-8 text-center">
                  <Sprout className="h-7 w-7 text-[#15803D] mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#14231A]">
                    {listings.some((l) => l.farmer_id === user?.id)
                      ? 'None of your crop lots match the current filters.'
                      : 'You have not added any crop lots for bidding yet.'}
                  </p>
                  <div className="mt-3 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={onOpenFarmerCreate}
                      className="rounded-lg bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534]"
                    >
                      Add Your Crop Lot
                    </button>
                    {listings.some((l) => l.farmer_id === user?.id) && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="text-xs font-semibold text-[#15803D] hover:underline"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {myFarmerListings.map((item) => renderListingCard(item, true))}
                </div>
              )}
            </div>

            {/* Interface 2: Crop Lots Added by Other Farmers */}
            <div className="rounded-xl border border-[#E2E8DF] bg-white p-5 sm:p-6 space-y-5">
              <div className="flex items-start gap-2.5 border-b border-[#E2E8DF] pb-4">
                <Users className="h-5 w-5 text-[#4A5D50] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-semibold text-[#14231A]">
                    {t.marketplace_other_lots} ({otherFarmerListings.length})
                  </h3>
                  <p className="text-xs text-[#4A5D50]">
                    Active and settled crop auctions listed by fellow farmers across mandis
                  </p>
                </div>
              </div>

              {otherFarmerListings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E2E8DF] bg-[#F7F8F5] p-8 text-center">
                  <Sprout className="h-7 w-7 text-[#4A5D50] mx-auto mb-2" />
                  <p className="text-sm font-medium text-[#14231A]">
                    No other farmers&apos; crop lots match your current filters.
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-3 text-xs font-semibold text-[#15803D] hover:underline"
                  >
                    Reset all filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {otherFarmerListings.map((item) => renderListingCard(item, false))}
                </div>
              )}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-[#E2E8DF] bg-white p-12 text-center">
            <Sprout className="h-8 w-8 text-[#4A5D50] mx-auto mb-2" />
            <p className="text-sm font-medium text-[#14231A]">No crop lots match your current filters.</p>
            <button
              onClick={resetFilters}
              className="mt-3 text-xs font-semibold text-[#15803D] hover:underline"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((item) => renderListingCard(item, false))}
          </div>
        )}
      </section>
    </div>
  );
};
