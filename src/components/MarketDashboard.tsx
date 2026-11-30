import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { ArrowUpRight, MapPin, TrendingUp } from 'lucide-react';
import type { TranslationDict } from '../i18n/languages';
import type { MarketAnalysis } from '../types';
import { MandiMapPanel } from './MandiMapPanel';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

interface MarketDashboardProps {
  t: TranslationDict;
}

const MARKET_COLORS = ['#15803D', '#D97706', '#2563EB', '#7C3AED'];

export const MarketDashboard: React.FC<MarketDashboardProps> = ({ t }) => {
  const [crops, setCrops] = useState<string[]>(['Tomato', 'Onion', 'Paddy', 'Turmeric', 'Ragi']);
  const [selectedCrop, setSelectedCrop] = useState('Tomato');
  const [analysis, setAnalysis] = useState<MarketAnalysis | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/markets/crops')
      .then((r) => r.json())
      .then((d) => d.crops?.length && setCrops(d.crops))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/markets/analysis?crop=${encodeURIComponent(selectedCrop)}`)
      .then((r) => r.json())
      .then((d) => setAnalysis(d))
      .finally(() => setLoading(false));
  }, [selectedCrop]);

  const chartData = useMemo(() => {
    if (!analysis || analysis.markets.length === 0) return null;
    const baseMarket = analysis.markets[0];
    const histLabels = baseMarket.history.map((h) => h.date.slice(5));
    const forecastLabels = baseMarket.forecast.map((f) => `${f.date.slice(5)} (ML)`);
    const allLabels = [...histLabels, ...forecastLabels];

    const datasets = analysis.markets.map((m, idx) => {
      const color = MARKET_COLORS[idx % MARKET_COLORS.length];
      const histPoints = m.history.map((h) => h.modal_price);
      const forecastPoints = m.forecast.map((f) => f.predicted_price);
      return {
        label: m.market_name,
        data: [...histPoints, ...forecastPoints],
        borderColor: color,
        backgroundColor: color,
        borderWidth: idx === 0 ? 3 : 2,
        tension: 0.25,
        pointRadius: 2.5,
      };
    });

    return { labels: allLabels, datasets };
  }, [analysis]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#14231A]">{t.market_intel_title}</h2>
          <p className="text-xs text-[#4A5D50]">
            Cross-mandi modal rates, 14-day historical trajectory, and 7-day regression trend prediction
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EEF2EA] rounded-lg flex-wrap">
          {crops.map((c) => (
            <button
              key={c}
              onClick={() => setSelectedCrop(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                selectedCrop === c ? 'bg-white text-[#14231A] shadow-xs' : 'text-[#4A5D50] hover:text-[#14231A]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {loading || !analysis ? (
        <div className="rounded-xl border border-[#E2E8DF] bg-white p-12 text-center text-sm text-[#4A5D50]">
          Computing Agmarknet trend forecast...
        </div>
      ) : (
        <>
          {/* Recommended Market + Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-5">
              <div className="text-xs font-medium text-[#15803D] flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                {t.market_recommended}
              </div>
              <div className="text-xl font-bold text-[#14231A] mt-1">{analysis.recommended_market.market_name}</div>
              <div className="text-xs text-[#4A5D50] mt-1 font-mono-nums">
                Projected ₹{analysis.recommended_market.predicted_7d_price.toLocaleString('en-IN')}/qtl (+
                {analysis.recommended_market.trend_pct}%)
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
              <div className="text-xs text-[#4A5D50]">State Average Modal Price</div>
              <div className="text-2xl font-bold font-mono-nums text-[#14231A] mt-1">
                ₹{analysis.average_current_price.toLocaleString('en-IN')}/qtl
              </div>
              <div className="text-xs text-[#4A5D50] mt-1">Across {analysis.markets.length} active APMCs</div>
            </div>

            <div className="rounded-xl border border-[#E2E8DF] bg-white p-5">
              <div className="text-xs text-[#4A5D50]">{t.market_predicted}</div>
              <div className="text-2xl font-bold font-mono-nums text-[#15803D] mt-1 flex items-center gap-1.5">
                ₹{analysis.recommended_market.predicted_7d_price.toLocaleString('en-IN')}/qtl
                <ArrowUpRight className="h-5 w-5" />
              </div>
              <div className="text-xs text-[#4A5D50] mt-1">Linear trend model · Direction: {analysis.recommended_market.direction}</div>
            </div>
          </div>

          {/* Historical vs Current + ML Forecast Chart */}
          <div className="rounded-xl border border-[#E2E8DF] bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#15803D]" />
                {analysis.crop_name}: 14-Day History & 7-Day ML Price Projection
              </h3>
              <span className="text-xs text-[#4A5D50]">Source: Agmarknet sample series (₹/Quintal)</span>
            </div>
            <div className="h-80">
              {chartData && (
                <Line
                  data={chartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: 'bottom' } },
                    scales: {
                      y: { ticks: { callback: (v) => `₹${v}` } },
                    },
                  }}
                />
              )}
            </div>
          </div>

          {/* Market Comparison Table */}
          <div className="rounded-xl border border-[#E2E8DF] bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8DF]">
              <h3 className="text-base font-semibold text-[#14231A]">Mandi-to-Mandi Price Comparison</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F7F8F5] text-xs text-[#4A5D50] border-b border-[#E2E8DF]">
                  <tr>
                    <th className="text-left px-6 py-3 font-medium">Market / APMC</th>
                    <th className="text-right px-6 py-3 font-medium">Current Modal</th>
                    <th className="text-right px-6 py-3 font-medium">Min – Max Range</th>
                    <th className="text-right px-6 py-3 font-medium">Arrivals (T)</th>
                    <th className="text-right px-6 py-3 font-medium">7-Day ML Forecast</th>
                    <th className="text-right px-6 py-3 font-medium">Trend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8DF]">
                  {analysis.markets.map((m, i) => (
                    <tr key={m.market_name} className="hover:bg-[#F7F8F5]">
                      <td className="px-6 py-3.5 font-medium text-[#14231A]">
                        {m.market_name} {i === 0 ? '· Top Pick' : ''}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono-nums font-semibold">
                        ₹{m.current_modal_price.toLocaleString('en-IN')}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono-nums text-[#4A5D50]">
                        ₹{m.min_price.toLocaleString('en-IN')} – ₹{m.max_price.toLocaleString('en-IN')}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono-nums">{m.arrivals_tonnes} T</td>
                      <td className="px-6 py-3.5 text-right font-mono-nums font-bold text-[#15803D]">
                        ₹{m.predicted_7d_price.toLocaleString('en-IN')}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono-nums text-[#15803D]">
                        {m.trend_pct >= 0 ? `+${m.trend_pct}%` : `${m.trend_pct}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {/* Live Google Maps APMC & Cold Storage Locator */}
          <MandiMapPanel selectedCrop={selectedCrop} />
        </>
      )}
    </div>
  );
};
