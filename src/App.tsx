import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Globe, LogOut, QrCode, Wallet as WalletIcon } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import enDict from './i18n/en.json';
import { LOCAL_TRANSLATIONS, SCHEDULED_LANGUAGES, type TranslationDict } from './i18n/languages';
import type { AppNotification, Listing, QrProfile, User, Wallet } from './types';
import { AuthModal } from './components/AuthModal';
import { MarketplaceView } from './components/MarketplaceView';
import { LiveBiddingRoom } from './components/LiveBiddingRoom';
import { FarmerDashboard } from './components/FarmerDashboard';
import { BuyerWalletView } from './components/BuyerWalletView';
import { MarketDashboard } from './components/MarketDashboard';
import { RewardsMarketplace } from './components/RewardsMarketplace';
import { AiAdvisorPanel } from './components/AiAdvisorPanel';
import { AdminDashboard } from './components/AdminDashboard';
import { BankLoanView } from './components/BankLoanView';
import { ProfileQrView } from './components/ProfileQrView';

type ActiveView =
  | 'marketplace'
  | 'bidding'
  | 'markets'
  | 'loans'
  | 'rewards'
  | 'advisor'
  | 'farmer_hub'
  | 'buyer_wallet'
  | 'profile'
  | 'admin';

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [qrProfile, setQrProfile] = useState<QrProfile | null>(null);
  const [points, setPoints] = useState<number>(0);

  const [listings, setListings] = useState<Listing[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);

  const [view, setView] = useState<ActiveView>('marketplace');
  const [activeListingId, setActiveListingId] = useState<number | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  // Multilingual state (22 Scheduled Languages)
  const [langCode, setLangCode] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('agriconnect_lang');
      if (saved && SCHEDULED_LANGUAGES.some((l) => l.code === saved)) {
        return saved;
      }
    } catch {
      // ignore storage access issues
    }
    return 'en';
  });
  const [aiTranslatedCache, setAiTranslatedCache] = useState<Record<string, TranslationDict>>(() => {
    try {
      const raw = localStorage.getItem('agriconnect_i18n_v2');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, TranslationDict>;
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore invalid cache
    }
    return {};
  });
  const [translatingLang, setTranslatingLang] = useState(false);
  const [langError, setLangError] = useState('');
  const manualLangSelectedRef = useRef(false);
  const latestLangReqRef = useRef(0);

  // Socket.IO connection
  const [socket, setSocket] = useState<Socket | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Google Maps Demo Key quota exceeded banner state (Case A)
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const activeLanguage = useMemo(
    () => SCHEDULED_LANGUAGES.find((l) => l.code === langCode) || SCHEDULED_LANGUAGES[0],
    [langCode]
  );

  const t: TranslationDict = useMemo(() => {
    if (LOCAL_TRANSLATIONS[langCode]) return LOCAL_TRANSLATIONS[langCode];
    const cached = aiTranslatedCache[langCode];
    if (cached) return { ...enDict, ...cached };
    return enDict;
  }, [langCode, aiTranslatedCache]);

  const fetchListings = async () => {
    try {
      const res = await fetch('/api/listings');
      const data = await res.json();
      if (res.ok) {
        setListings(data.listings || []);
        if (!activeListingId && data.listings?.length > 0) {
          const openOne = data.listings.find((l: Listing) => l.status === 'open') || data.listings[0];
          setActiveListingId(openOne.id);
        }
      }
    } catch {
      // keep existing state
    }
  };

  const fetchAccountContext = async (activeToken: string) => {
    try {
      const [meRes, nRes] = await Promise.all([
        fetch('/api/auth/me', { headers: { Authorization: `Bearer ${activeToken}` } }),
        fetch('/api/notifications', { headers: { Authorization: `Bearer ${activeToken}` } }),
      ]);
      if (meRes.ok) {
        const meData = await meRes.json();
        setUser(meData.user);
        setWallet(meData.wallet || null);
        setQrProfile(meData.qrProfile || null);
        setPoints(meData.points || 0);
      }
      if (nRes.ok) {
        const nData = await nRes.json();
        setNotifications(nData.notifications || []);
      }
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    fetchListings();
    const s = io({ transports: ['websocket', 'polling'] });
    setSocket(s);

    s.on('connect', () => setSocketConnected(true));
    s.on('disconnect', () => setSocketConnected(false));

    s.on('listing:created', (newListing: Listing) => {
      setListings((prev) => (prev.some((l) => l.id === newListing.id) ? prev : [newListing, ...prev]));
    });

    s.on('listing:updated', (updated: Listing) => {
      setListings((prev) => prev.map((l) => (l.id === updated.id ? { ...l, ...updated } : l)));
    });

    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);

    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
      s.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!socket || !user) return;
    socket.emit('join_user', user.id);

    const onNotif = (notif: AppNotification) => {
      setNotifications((prev) => (prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]));
      if (token) fetchAccountContext(token);
    };
    socket.on('notification:new', onNotif);
    return () => {
      socket.off('notification:new', onNotif);
    };
  }, [socket, user, token]);

  const applyLanguage = async (newCode: string, options?: { isManual?: boolean; forceRetry?: boolean }) => {
    const cleanCode = SCHEDULED_LANGUAGES.some((l) => l.code === newCode) ? newCode : 'en';
    if (options?.isManual) {
      manualLangSelectedRef.current = true;
    }

    setLangCode(cleanCode);
    setLangError('');
    try {
      localStorage.setItem('agriconnect_lang', cleanCode);
    } catch {
      // ignore storage errors
    }

    if (token) {
      setUser((prev) => (prev ? { ...prev, language: cleanCode } : prev));
      fetch('/api/auth/language', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ language: cleanCode }),
      }).catch(() => {});
    }

    const existingCached = aiTranslatedCache[cleanCode];
    const hasAllKeys =
      existingCached && Object.keys(enDict).every((k) => typeof existingCached[k as keyof TranslationDict] === 'string');

    if (!LOCAL_TRANSLATIONS[cleanCode] && (!hasAllKeys || options?.forceRetry)) {
      const target = SCHEDULED_LANGUAGES.find((l) => l.code === cleanCode);
      if (!target) return;
      const reqId = ++latestLangReqRef.current;
      setTranslatingLang(true);
      try {
        const res = await fetch('/api/ai/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language_code: target.code,
            language_name: target.name,
            dictionary: enDict,
          }),
        });
        const data = await res.json();
        if (reqId !== latestLangReqRef.current) return;
        if (res.ok && data.translations) {
          const merged = { ...enDict, ...data.translations } as TranslationDict;
          setAiTranslatedCache((prev) => {
            const next = { ...prev, [cleanCode]: merged };
            try {
              localStorage.setItem('agriconnect_i18n_v2', JSON.stringify(next));
            } catch {
              // ignore storage quota errors
            }
            return next;
          });
        } else {
          setLangError(
            `Could not load ${target.nativeName} (${target.name}) translation right now. ${data?.error ? 'Upstream AI service is busy.' : ''}`
          );
        }
      } catch {
        if (reqId !== latestLangReqRef.current) return;
        setLangError(`Network error while translating interface to ${target.nativeName} (${target.name}).`);
      } finally {
        if (reqId === latestLangReqRef.current) {
          setTranslatingLang(false);
        }
      }
    } else {
      setTranslatingLang(false);
    }
  };

  const handleLanguageChange = (newCode: string) => applyLanguage(newCode, { isManual: true });

  useEffect(() => {
    if (!LOCAL_TRANSLATIONS[langCode]) {
      const existing = aiTranslatedCache[langCode];
      const hasAllKeys =
        existing && Object.keys(enDict).every((k) => typeof existing[k as keyof TranslationDict] === 'string');
      if (!hasAllKeys) {
        applyLanguage(langCode);
      }
    }
  }, []);

  const handleAuthSuccess = (newToken: string, loggedUser: User) => {
    setToken(newToken);
    setUser(loggedUser);
    if (!manualLangSelectedRef.current && loggedUser.language && loggedUser.language !== langCode) {
      applyLanguage(loggedUser.language);
    }
    fetchAccountContext(newToken);
  };

  const handleSignOut = () => {
    setToken(null);
    setUser(null);
    setWallet(null);
    setQrProfile(null);
    setPoints(0);
    setNotifications([]);
    setView('marketplace');
  };

  const handleQuickAddFunds = async (amount: number) => {
    if (!token) return;
    const res = await fetch('/api/wallet/add-funds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ amount }),
    });
    if (res.ok) {
      await fetchAccountContext(token);
    }
  };

  const enterBiddingRoom = (listingId: number) => {
    setActiveListingId(listingId);
    setView('bidding');
  };

  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  const markNotificationsRead = async () => {
    setShowNotifs((v) => !v);
    if (token && unreadCount > 0) {
      await fetch('/api/notifications/read-all', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8F5] text-[#14231A]">
      {gmpQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Google Maps Demo Quota Reached:</strong> Daily demo quota limit exceeded.{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline text-amber-900 hover:text-amber-700"
              >
                Switch to your own Cloud API key to continue
              </a>
              .
            </span>
            <button
              type="button"
              onClick={() => setGmpQuotaExceeded(false)}
              className="font-semibold text-amber-900 hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white border-b border-[#E2E8DF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            onClick={() => setView('marketplace')}
            className="text-lg font-bold font-display tracking-tight text-[#14231A] whitespace-nowrap shrink-0"
          >
            {t.app_name}
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4A5D50]">
            {(
              [
                ['marketplace', t.nav_marketplace],
                ['bidding', t.nav_bidding],
                ['markets', t.nav_markets],
                ['loans', t.nav_loans],
                ['rewards', t.nav_rewards],
                ['advisor', t.nav_advisor],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setView(key)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  view === key
                    ? 'border-[#15803D] text-[#14231A] font-semibold'
                    : 'border-transparent hover:text-[#14231A]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {user ? (
              <button
                onClick={handleSignOut}
                className="px-4 py-2 rounded-lg border border-[#E2E8DF] text-xs font-semibold text-[#14231A] hover:bg-[#F7F8F5] transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="inline h-3.5 w-3.5 mr-1.5" />
                {t.cta_sign_out}
              </button>
            ) : (
              <button
                onClick={() => setAuthOpen(true)}
                className="px-4 py-2 rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
              >
                {t.cta_sign_in}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Workspace Sub-Toolbar (Role Switch / Wallet / Language / Notifications + Mobile Nav) */}
      <div className="bg-[#EEF2EA] border-b border-[#E2E8DF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Role Workspace Tabs & Mobile Links */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex md:hidden items-center gap-1.5 mr-2">
              <button onClick={() => setView('marketplace')} className="text-xs font-medium px-2 py-1 rounded bg-white">
                {t.nav_marketplace}
              </button>
              <button onClick={() => setView('bidding')} className="text-xs font-medium px-2 py-1 rounded bg-white">
                {t.nav_bidding}
              </button>
              <button onClick={() => setView('markets')} className="text-xs font-medium px-2 py-1 rounded bg-white">
                {t.nav_markets}
              </button>
              <button onClick={() => setView('loans')} className="text-xs font-medium px-2 py-1 rounded bg-white">
                {t.nav_loans}
              </button>
              <button onClick={() => setView('advisor')} className="text-xs font-medium px-2 py-1 rounded bg-white">
                {t.nav_advisor}
              </button>
            </div>

            {user ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[#14231A]">
                  {user.name} · {user.role.toUpperCase()}
                </span>
                {user.role === 'farmer' && (
                  <button
                    onClick={() => setView('farmer_hub')}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                      view === 'farmer_hub' ? 'bg-[#14231A] text-white' : 'bg-white text-[#14231A] hover:bg-[#F7F8F5]'
                    }`}
                  >
                    {t.nav_farmer_dashboard} ({points} pts)
                  </button>
                )}
                {user.role === 'buyer' && (
                  <button
                    onClick={() => setView('buyer_wallet')}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors font-mono-nums ${
                      view === 'buyer_wallet' ? 'bg-[#14231A] text-white' : 'bg-white text-[#14231A] hover:bg-[#F7F8F5]'
                    }`}
                  >
                    <WalletIcon className="inline h-3.5 w-3.5 mr-1 text-[#15803D]" />
                    ₹{(wallet?.balance || 0).toLocaleString('en-IN')}
                  </button>
                )}
                {user.role === 'admin' && (
                  <button
                    onClick={() => setView('admin')}
                    className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                      view === 'admin' ? 'bg-[#14231A] text-white' : 'bg-white text-[#14231A] hover:bg-[#F7F8F5]'
                    }`}
                  >
                    {t.nav_admin}
                  </button>
                )}
                <button
                  onClick={() => setView('profile')}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors inline-flex items-center gap-1.5 ${
                    view === 'profile' ? 'bg-[#14231A] text-white' : 'bg-white text-[#14231A] hover:bg-[#F7F8F5]'
                  }`}
                >
                  <QrCode className={`h-3.5 w-3.5 ${qrProfile?.qr_linked ? 'text-[#15803D]' : 'text-amber-600'}`} />
                  {qrProfile?.qr_linked ? t.nav_profile_qr : t.nav_setup_qr}
                </button>
                <button
                  onClick={() => setAuthOpen(true)}
                  className="text-xs font-medium text-[#15803D] hover:underline ml-1"
                >
                  {t.cta_switch_demo}
                </button>
              </div>
            ) : (
              <span className="text-xs text-[#4A5D50]">
                Demo Flow: Sign in as Farmer or Buyer to list crops, bid live, and settle wallets.
              </span>
            )}
          </div>

          {/* Language Selector & Real Notifications */}
          <div className="flex items-center gap-3 relative">
            <div className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-[#4A5D50]" />
              <select
                value={langCode}
                onChange={(e) => handleLanguageChange(e.target.value)}
                aria-label="Select interface language"
                className="rounded-md border border-[#E2E8DF] bg-white px-2.5 py-1 text-xs font-medium text-[#14231A] focus:outline-none"
              >
                {SCHEDULED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} ({l.name})
                  </option>
                ))}
              </select>
              {translatingLang && <span className="text-xs text-[#4A5D50]">Translating...</span>}
            </div>

            {user && (
              <button
                onClick={markNotificationsRead}
                className="relative rounded-md border border-[#E2E8DF] bg-white px-2.5 py-1 text-xs font-medium text-[#14231A] hover:bg-[#F7F8F5]"
                aria-label="Notifications"
              >
                <Bell className="inline h-3.5 w-3.5" />
                {unreadCount > 0 && (
                  <span className="ml-1 font-mono-nums font-bold text-[#15803D]">{unreadCount}</span>
                )}
              </button>
            )}

            {showNotifs && user && (
              <div className="absolute right-0 top-9 z-40 w-80 rounded-xl border border-[#E2E8DF] bg-white shadow-lg p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#14231A] pb-1 border-b border-[#E2E8DF]">
                  <span>Notifications</span>
                  <button onClick={() => setShowNotifs(false)} className="text-[#4A5D50]">
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-[#4A5D50] py-3 text-center">No notifications yet.</p>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#E2E8DF]">
                    {notifications.map((n) => (
                      <div key={n.id} className="py-2 text-xs">
                        <div className="font-semibold text-[#14231A]">{n.title}</div>
                        <div className="text-[#4A5D50] mt-0.5">{n.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {langError && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>{langError}</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => applyLanguage(langCode, { isManual: true, forceRetry: true })}
                className="font-semibold text-[#15803D] hover:underline"
              >
                Retry Translation
              </button>
              <button
                type="button"
                onClick={() => setLangError('')}
                className="font-semibold text-amber-900 hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {view === 'marketplace' && (
          <MarketplaceView
            listings={listings}
            user={user}
            t={t}
            onEnterRoom={enterBiddingRoom}
            onOpenFarmerCreate={() => setView('farmer_hub')}
            onOpenAuth={() => setAuthOpen(true)}
          />
        )}

        {view === 'bidding' && activeListingId && (
          <LiveBiddingRoom
            listingId={activeListingId}
            socket={socket}
            socketConnected={socketConnected}
            user={user}
            token={token}
            wallet={wallet}
            t={t}
            onBack={() => setView('marketplace')}
            onOpenAuth={() => setAuthOpen(true)}
            onRefreshGlobal={() => {
              fetchListings();
              if (token) fetchAccountContext(token);
            }}
            onQuickAddFunds={handleQuickAddFunds}
          />
        )}

        {view === 'farmer_hub' && token && user && (
          <FarmerDashboard
            token={token}
            user={user}
            t={t}
            onEnterRoom={enterBiddingRoom}
            onRefreshGlobal={() => {
              fetchListings();
              fetchAccountContext(token);
            }}
          />
        )}

        {view === 'buyer_wallet' && token && (
          <BuyerWalletView
            token={token}
            user={user}
            linkedUpiId={qrProfile?.upi_id}
            t={t}
            onEnterRoom={enterBiddingRoom}
            onWalletUpdated={() => fetchAccountContext(token)}
          />
        )}

        {view === 'markets' && <MarketDashboard t={t} />}

        {view === 'loans' && (
          <BankLoanView
            user={user}
            token={token}
            wallet={wallet}
            t={t}
            onOpenAuth={() => setAuthOpen(true)}
            onRefreshGlobal={() => {
              if (token) fetchAccountContext(token);
            }}
          />
        )}

        {view === 'rewards' && (
          <RewardsMarketplace
            user={user}
            token={token}
            t={t}
            onOpenAuth={() => setAuthOpen(true)}
          />
        )}

        {view === 'advisor' && (
          <AiAdvisorPanel
            user={user}
            token={token}
            language={activeLanguage}
            t={t}
            onOpenAuth={() => setAuthOpen(true)}
          />
        )}

        {view === 'profile' && token && user && (
          <ProfileQrView
            token={token}
            user={user}
            t={t}
            activeLangCode={langCode}
            onLanguageChange={(nextCode) => handleLanguageChange(nextCode)}
            onProfileSaved={() => {
              fetchAccountContext(token);
              fetchListings();
            }}
          />
        )}

        {view === 'admin' && token && <AdminDashboard token={token} />}
      </main>

      <footer className="border-t border-[#E2E8DF] bg-white py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#4A5D50]">
          <span>{t.app_name} — Direct Farmer-to-Buyer Commodity Exchange</span>
          <span>Mandi Price Reference: Agmarknet (data.gov.in) · 22 Scheduled Languages</span>
        </div>
      </footer>

      <AuthModal
        isOpen={authOpen}
        currentLangCode={langCode}
        onClose={() => setAuthOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
