import React, { useEffect, useState } from 'react';
import { Award, Package, ShoppingBag, Tag } from 'lucide-react';
import type { TranslationDict } from '../i18n/languages';
import type { RewardOrder, RewardProduct, User } from '../types';

interface RewardsMarketplaceProps {
  user: User | null;
  token: string | null;
  t: TranslationDict;
  onOpenAuth: () => void;
}

export const RewardsMarketplace: React.FC<RewardsMarketplaceProps> = ({
  user,
  token,
  t,
  onOpenAuth,
}) => {
  const [products, setProducts] = useState<RewardProduct[]>([]);
  const [category, setCategory] = useState<string>('all');
  const [points, setPoints] = useState<number>(0);
  const [orders, setOrders] = useState<RewardOrder[]>([]);
  const [history, setHistory] = useState<Array<{ id: number; points: number; reason: string; created_at: string }>>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadRewards = async () => {
    const pRes = await fetch('/api/rewards/products');
    const pData = await pRes.json();
    if (pRes.ok) setProducts(pData.products || []);

    if (token) {
      const sRes = await fetch('/api/rewards/summary', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const sData = await sRes.json();
      if (sRes.ok) {
        setPoints(sData.points || 0);
        setOrders(sData.orders || []);
        setHistory(sData.history || []);
      }
    }
  };

  useEffect(() => {
    loadRewards();
  }, [token]);

  const handleRedeem = async (product: RewardProduct) => {
    if (!token) {
      onOpenAuth();
      return;
    }
    setFeedback(null);
    const res = await fetch('/api/rewards/redeem', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ product_id: product.id, quantity: 1 }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback({ ok: true, text: `Order confirmed for ${product.name}! Remaining points: ${data.remaining_points}` });
      loadRewards();
    } else {
      setFeedback({ ok: false, text: data.error || 'Could not redeem points' });
    }
  };

  const filtered = category === 'all' ? products : products.filter((p) => p.category === category);

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-[#E2E8DF] bg-white p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[#14231A]">{t.rewards_title}</h2>
            <p className="text-sm text-[#4A5D50] mt-1">
              Earn points on free registration (+150), profile completion (+100), each crop listing (+75), and every completed sale (+120). Redeem for farm tools, seeds, fertilizers, and partner discounts.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2">
            {[
              ['all', 'All Items'],
              ['tools', 'Tools & Sprayers'],
              ['seeds', 'Seeds'],
              ['fertilizers', 'Fertilizers'],
              ['company_offer', 'Company Offers'],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setCategory(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  category === key ? 'bg-[#14231A] text-white' : 'bg-[#EEF2EA] text-[#4A5D50] hover:text-[#14231A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#E2E8DF] bg-[#14231A] text-white p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-emerald-200">{t.farmer_points}</span>
            <Award className="h-5 w-5 text-amber-400" />
          </div>
          <div className="text-4xl font-bold font-mono-nums mt-2">
            {user?.role === 'farmer' || user?.role === 'admin' ? `${points} pts` : 'Farmer Benefit'}
          </div>
          <div className="text-xs text-emerald-100/80 mt-3">
            {user?.role === 'farmer'
              ? 'Redeem immediately below with zero cash checkout.'
              : 'Sign in as a Farmer to earn and redeem equipment reward points.'}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Equipment & Offers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {filtered.map((p) => {
          const discountedInr = Math.round(p.mrp_inr * (1 - p.discount_percent / 100));
          return (
            <div key={p.id} className="rounded-xl border border-[#E2E8DF] bg-white p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs text-[#4A5D50] flex items-center justify-between">
                  <span>{p.partner_company}</span>
                  <span className="font-semibold text-[#15803D]">{p.discount_percent}% OFF</span>
                </div>
                <h3 className="text-base font-semibold text-[#14231A] leading-snug">{p.name}</h3>
                <p className="text-xs text-[#4A5D50] leading-relaxed">{p.description}</p>
              </div>

              <div className="space-y-3 pt-3 border-t border-[#E2E8DF]">
                <div className="flex items-baseline justify-between">
                  <div>
                    <span className="text-lg font-bold font-mono-nums text-[#15803D]">{p.points_cost} pts</span>
                    <span className="ml-2 text-xs font-mono-nums text-[#4A5D50] line-through">
                      ₹{p.mrp_inr}
                    </span>
                  </div>
                  <span className="text-xs font-mono-nums text-[#4A5D50]">
                    <Tag className="inline h-3 w-3 mr-0.5" />
                    Val ₹{discountedInr}
                  </span>
                </div>

                <button
                  onClick={() => handleRedeem(p)}
                  disabled={user?.role === 'buyer'}
                  className="w-full rounded-lg bg-[#14231A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-40 transition-colors"
                >
                  <ShoppingBag className="inline h-3.5 w-3.5 mr-1.5" />
                  {user?.role === 'buyer' ? 'Farmers Only' : `Redeem (${p.points_cost} pts)`}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Order History & Points Ledger */}
      {token && (user?.role === 'farmer' || user?.role === 'admin') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
            <h3 className="text-base font-semibold text-[#14231A] mb-3 flex items-center gap-2">
              <Package className="h-4 w-4 text-[#15803D]" />
              Equipment Order History
            </h3>
            {orders.length === 0 ? (
              <p className="text-xs text-[#4A5D50]">No redeemed equipment orders yet.</p>
            ) : (
              <div className="divide-y divide-[#E2E8DF]">
                {orders.map((o) => (
                  <div key={o.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div>
                      <div className="font-medium text-[#14231A]">{o.product_name}</div>
                      <div className="text-xs text-[#4A5D50]">Status: {o.status.toUpperCase()}</div>
                    </div>
                    <div className="font-mono-nums font-semibold text-[#14231A]">-{o.points_spent} pts</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
            <h3 className="text-base font-semibold text-[#14231A] mb-3">Reward Points Activity</h3>
            <div className="divide-y divide-[#E2E8DF]">
              {history.map((h) => (
                <div key={h.id} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="text-[#4A5D50]">{h.reason}</span>
                  <span className="font-mono-nums font-bold text-[#15803D]">+{h.points} pts</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
