import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Gavel, ShieldAlert, Sprout, TrendingUp, XCircle } from 'lucide-react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Filler,
} from 'chart.js';
import type { Socket } from 'socket.io-client';
import type { TranslationDict } from '../i18n/languages';
import type { Bid, DealTransaction, Listing, User, Wallet } from '../types';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler);

interface LiveBiddingRoomProps {
  listingId: number;
  socket: Socket | null;
  socketConnected: boolean;
  user: User | null;
  token: string | null;
  wallet: Wallet | null;
  t: TranslationDict;
  onBack: () => void;
  onOpenAuth: () => void;
  onRefreshGlobal: () => void;
  onQuickAddFunds: (amount: number) => Promise<void>;
}

export const LiveBiddingRoom: React.FC<LiveBiddingRoomProps> = ({
  listingId,
  socket,
  socketConnected,
  user,
  token,
  wallet,
  t,
  onBack,
  onOpenAuth,
  onRefreshGlobal,
  onQuickAddFunds,
}) => {
  const [listing, setListing] = useState<Listing | null>(null);
  const [bids, setBids] = useState<Bid[]>([]);
  const [bidAmount, setBidAmount] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [settledTx, setSettledTx] = useState<DealTransaction | null>(null);

  const loadRoom = async () => {
    try {
      const res = await fetch(`/api/listings/${listingId}`);
      const data = await res.json();
      if (res.ok) {
        setListing(data.listing);
        setBids(data.bids || []);
        const nextMin =
          data.listing.current_highest_bid > 0
            ? data.listing.current_highest_bid + 50
            : data.listing.min_price_per_quintal;
        setBidAmount(String(nextMin));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setFeedback(null);
    setSettledTx(null);
    loadRoom();
  }, [listingId]);

  useEffect(() => {
    if (!socket) return;
    socket.emit('join_listing', listingId);

    const handleNewBid = (payload: { listing: Listing; bid: Bid }) => {
      if (payload.listing.id !== listingId) return;
      setListing(payload.listing);
      setBids((prev) => {
        if (prev.some((b) => b.id === payload.bid.id)) return prev;
        const updatedPrev = prev.map((b) => (b.status === 'active' ? { ...b, status: 'outbid' as const } : b));
        return [payload.bid, ...updatedPrev];
      });
      setBidAmount(String(payload.listing.current_highest_bid + 50));
    };

    const handleAccepted = (payload: { listing: Listing; transaction: DealTransaction }) => {
      if (payload.listing.id !== listingId) return;
      setListing(payload.listing);
      setSettledTx(payload.transaction);
      loadRoom();
      onRefreshGlobal();
    };

    const handleRejected = (payload: { listing: Listing }) => {
      if (payload.listing.id !== listingId) return;
      setListing(payload.listing);
      loadRoom();
    };

    socket.on('bid:new', handleNewBid);
    socket.on('bid:accepted', handleAccepted);
    socket.on('bid:rejected', handleRejected);

    return () => {
      socket.emit('leave_listing', listingId);
      socket.off('bid:new', handleNewBid);
      socket.off('bid:accepted', handleAccepted);
      socket.off('bid:rejected', handleRejected);
    };
  }, [socket, listingId]);

  const minRequired = useMemo(() => {
    if (!listing) return 0;
    return listing.current_highest_bid > 0 ? listing.current_highest_bid + 1 : listing.min_price_per_quintal;
  }, [listing]);

  const chartData = useMemo(() => {
    const ordered = [...bids].reverse();
    if (!listing) return null;
    const labels = ['Reserve', ...ordered.map((_, i) => `Bid #${i + 1}`)];
    const values = [listing.min_price_per_quintal, ...ordered.map((b) => b.amount_per_quintal)];
    return {
      labels,
      datasets: [
        {
          label: 'Bid Price (₹/qtl)',
          data: values,
          borderColor: '#15803D',
          backgroundColor: 'rgba(21, 128, 61, 0.10)',
          fill: true,
          tension: 0.25,
          pointRadius: 4,
        },
      ],
    };
  }, [bids, listing]);

  const handlePlaceBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onOpenAuth();
      return;
    }
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/listings/${listingId}/bids`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount_per_quintal: Number(bidAmount) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bid rejected');
      setFeedback({ type: 'ok', text: `Live bid ₹${bidAmount}/qtl broadcast to auction room.` });
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Bid failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptBid = async (bidId?: number) => {
    if (!token) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/listings/${listingId}/accept-bid`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bid_id: bidId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not accept bid');
      setSettledTx(data.transaction);
      setFeedback({
        type: 'ok',
        text: `Deal closed! Wallet settled (${data.transaction.receipt_code}) & +${data.points_earned} reward points added.`,
      });
      loadRoom();
      onRefreshGlobal();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Accept failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectBid = async (bidId: number) => {
    if (!token) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/listings/${listingId}/reject-bid`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bid_id: bidId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reject bid');
      setFeedback({ type: 'ok', text: 'Offer declined. Buyers notified in real time.' });
      loadRoom();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Reject failed' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="rounded-xl border border-[#E2E8DF] bg-white p-12 text-center text-sm text-[#4A5D50]">Loading live auction room...</div>;
  }

  if (!listing) {
    return <div className="rounded-xl border border-[#E2E8DF] bg-white p-12 text-center text-sm text-red-700">Listing not found.</div>;
  }

  const isOwnerFarmer = user && (user.id === listing.farmer_id || user.role === 'admin');
  const isBuyer = user?.role === 'buyer';
  const totalBidPreview = Math.round((Number(bidAmount) || 0) * listing.quantity_quintals);
  const needsWalletTopup = isBuyer && wallet && wallet.balance < totalBidPreview;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#4A5D50] hover:text-[#14231A]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Marketplace
        </button>

        {/* Real Socket.IO telemetry indicator */}
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#4A5D50]">
          <span
            className={`h-2 w-2 rounded-full ${socketConnected ? 'bg-[#15803D] animate-pulse' : 'bg-amber-500'}`}
          />
          <span>{socketConnected ? `Socket.IO Live · Room #${listing.id}` : 'Connecting Socket.IO...'}</span>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {settledTx && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-[#15803D] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-[#14231A]">
                Auction Settled — Receipt {settledTx.receipt_code}
              </div>
              <div className="text-xs text-[#4A5D50] mt-0.5">
                {settledTx.quantity_quintals} Qtl {settledTx.crop_name} @ ₹{settledTx.price_per_quintal.toLocaleString('en-IN')}/qtl · Total ₹
                {settledTx.total_amount.toLocaleString('en-IN')} debited from buyer wallet.
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Crop Specs + Bid Progression Chart */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border border-[#E2E8DF] bg-white overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-12">
              <div className="sm:col-span-5 bg-[#EEF2EA] min-h-[200px] flex items-center justify-center">
                {listing.image_url ? (
                  <img
                    src={listing.image_url}
                    alt={listing.crop_name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-[#4A5D50] p-6 text-center">
                    <Sprout className="h-9 w-9 mb-1.5" />
                    <span className="text-xs font-medium">{listing.crop_name}</span>
                  </div>
                )}
              </div>
              <div className="sm:col-span-7 p-6 space-y-4">
                <div>
                  <div className="text-xs text-[#4A5D50]">
                    {listing.quality_grade} · {listing.location} · Harvested {listing.harvest_date}
                  </div>
                  <h2 className="text-2xl font-bold text-[#14231A] mt-1">
                    {listing.crop_name} ({listing.variety})
                  </h2>
                  <div className="text-xs text-[#4A5D50] mt-1">Listed by Farmer {listing.farmer_name}</div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#E2E8DF]">
                  <div>
                    <div className="text-xs text-[#4A5D50]">{t.quantity}</div>
                    <div className="text-base font-bold font-mono-nums text-[#14231A]">
                      {listing.quantity_quintals} {t.quintals}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#4A5D50]">{t.min_price}</div>
                    <div className="text-base font-bold font-mono-nums text-[#14231A]">
                      ₹{listing.min_price_per_quintal.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#4A5D50]">{t.highest_bid}</div>
                    <div className="text-lg font-bold font-mono-nums text-[#15803D]">
                      {listing.current_highest_bid > 0
                        ? `₹${listing.current_highest_bid.toLocaleString('en-IN')}`
                        : 'No bids'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Price Ticker Chart */}
          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#15803D]" />
                <h3 className="text-sm font-semibold text-[#14231A]">Live Stock-Ticker Bid Progression</h3>
              </div>
              <span className="text-xs font-mono-nums text-[#4A5D50]">{bids.length} total bids</span>
            </div>
            <div className="h-56">
              {chartData && (
                <Line
                  data={chartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                      y: { ticks: { callback: (v) => `₹${v}` } },
                    },
                  }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Right: Live Bidding Controls & Orderbook Tape */}
        <div className="lg:col-span-5 space-y-6">
          {/* Action Box */}
          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
                <Gavel className="h-4 w-4 text-[#15803D]" />
                {listing.status === 'open' ? 'Live Auction Desk' : 'Auction Closed'}
              </h3>
              <span className="text-xs font-semibold text-[#15803D]">
                {listing.status === 'open' ? t.status_open : t.status_sold}
              </span>
            </div>

            {listing.status === 'open' ? (
              <>
                {!user && (
                  <div className="rounded-lg bg-[#F7F8F5] border border-[#E2E8DF] p-4 space-y-3">
                    <p className="text-sm text-[#4A5D50]">
                      Sign in as a Buyer (to place live bids) or as the Farmer (to accept offers).
                    </p>
                    <button
                      onClick={onOpenAuth}
                      className="w-full rounded-lg bg-[#15803D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534]"
                    >
                      Sign In / Switch Demo User
                    </button>
                  </div>
                )}

                {isBuyer && (
                  <form onSubmit={handlePlaceBid} className="space-y-4">
                    <div className="flex items-center justify-between text-xs text-[#4A5D50]">
                      <span>Your Wallet: <strong className="font-mono-nums text-[#14231A]">₹{(wallet?.balance || 0).toLocaleString('en-IN')}</strong></span>
                      <span>Min Next Bid: <strong className="font-mono-nums text-[#15803D]">₹{minRequired}/qtl</strong></span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {[50, 100, 250].map((inc) => {
                        const base = listing.current_highest_bid > 0 ? listing.current_highest_bid : listing.min_price_per_quintal;
                        const val = base + inc;
                        return (
                          <button
                            key={inc}
                            type="button"
                            onClick={() => setBidAmount(String(val))}
                            className="rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3 py-1.5 text-xs font-mono-nums font-medium text-[#14231A] hover:border-[#15803D]"
                          >
                            +₹{inc} (₹{val})
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#4A5D50] mb-1">Bid Price (₹ per Quintal)</label>
                      <input
                        type="number"
                        min={minRequired}
                        step="any"
                        value={bidAmount}
                        onChange={(e) => setBidAmount(e.target.value)}
                        className="w-full rounded-lg border border-[#E2E8DF] px-3 py-2.5 text-base font-mono-nums font-semibold focus:border-[#15803D] focus:outline-none"
                        required
                      />
                      <div className="mt-1.5 text-xs text-[#4A5D50] font-mono-nums">
                        Total Lot Value ({listing.quantity_quintals} Qtl):{' '}
                        <strong className="text-[#14231A]">₹{totalBidPreview.toLocaleString('en-IN')}</strong>
                      </div>
                    </div>

                    {needsWalletTopup && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-center justify-between gap-2">
                        <span>
                          <ShieldAlert className="inline h-4 w-4 mr-1" />
                          Wallet short by ₹{(totalBidPreview - (wallet?.balance || 0)).toLocaleString('en-IN')}
                        </span>
                        <button
                          type="button"
                          onClick={() => onQuickAddFunds(100000)}
                          className="rounded bg-amber-700 px-2.5 py-1 text-white font-semibold hover:bg-amber-800 whitespace-nowrap"
                        >
                          +₹1L Sandbox
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                    >
                      {submitting ? 'Broadcasting...' : t.bid_place}
                    </button>
                  </form>
                )}

                {isOwnerFarmer && (
                  <div className="space-y-3">
                    <p className="text-xs text-[#4A5D50]">
                      Incoming buyer bids appear here instantaneously. Accepting the highest bid closes the lot and settles funds immediately.
                    </p>
                    <button
                      disabled={submitting || listing.current_highest_bid <= 0}
                      onClick={() => handleAcceptBid()}
                      className="w-full rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                    >
                      {listing.current_highest_bid > 0
                        ? `${t.bid_accept} (₹${listing.current_highest_bid.toLocaleString('en-IN')}/qtl)`
                        : 'Waiting for Buyer Bids...'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-lg bg-[#F7F8F5] border border-[#E2E8DF] p-4 text-sm text-[#4A5D50]">
                Sold to <strong className="text-[#14231A]">{listing.highest_bidder_name}</strong> at{' '}
                <strong className="font-mono-nums text-[#15803D]">
                  ₹{listing.current_highest_bid.toLocaleString('en-IN')}/qtl
                </strong>
                .
              </div>
            )}
          </div>

          {/* Live Bid Tape */}
          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
            <h3 className="text-sm font-semibold text-[#14231A] mb-3">Live Orderbook Tape</h3>
            {bids.length === 0 ? (
              <p className="text-xs text-[#4A5D50] py-6 text-center">No bids placed yet. Be the first buyer to open bidding!</p>
            ) : (
              <div className="divide-y divide-[#E2E8DF] max-h-80 overflow-y-auto">
                {bids.map((b) => (
                  <div key={b.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-[#14231A]">
                        {b.business_name || b.buyer_name}
                      </div>
                      <div className="text-xs text-[#4A5D50]">
                        {b.status.toUpperCase()} · {new Date(b.created_at + 'Z').toLocaleTimeString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <div className="text-sm font-bold font-mono-nums text-[#14231A]">
                          ₹{b.amount_per_quintal.toLocaleString('en-IN')}/qtl
                        </div>
                        <div className="text-xs font-mono-nums text-[#4A5D50]">
                          ₹{b.total_amount.toLocaleString('en-IN')}
                        </div>
                      </div>
                      {isOwnerFarmer && listing.status === 'open' && b.status === 'active' && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleAcceptBid(b.id)}
                            title="Accept this bid"
                            className="rounded p-1.5 text-[#15803D] hover:bg-emerald-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleRejectBid(b.id)}
                            title="Decline this bid"
                            className="rounded p-1.5 text-red-600 hover:bg-red-50"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
