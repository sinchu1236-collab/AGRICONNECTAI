import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

/**
 * SQLite database initialization and seed helper for AgriConnect AI.
 * Uses Node.js built-in `node:sqlite` (zero native build dependencies).
 * All SQL queries use parameterized statements (?) to prevent SQL injection.
 */

const DB_PATH = path.resolve(process.cwd(), 'agriconnect.db');
export const db = new DatabaseSync(DB_PATH);

// Enable foreign keys and WAL mode for smoother concurrent reads/writes
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('farmer', 'buyer', 'admin')),
      language TEXT NOT NULL DEFAULT 'en',
      location TEXT NOT NULL DEFAULT 'Karnataka',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS farmers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      farm_size_acres REAL NOT NULL DEFAULT 2.5,
      primary_crops TEXT NOT NULL DEFAULT 'Tomato, Onion',
      upi_id TEXT NOT NULL DEFAULT '',
      profile_completed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS buyers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_name TEXT NOT NULL,
      gst_number TEXT NOT NULL DEFAULT '',
      preferred_crops TEXT NOT NULL DEFAULT 'Tomato, Onion, Paddy'
    );

    CREATE TABLE IF NOT EXISTS listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farmer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      crop_name TEXT NOT NULL,
      variety TEXT NOT NULL DEFAULT 'Standard',
      quantity_quintals REAL NOT NULL,
      quality_grade TEXT NOT NULL DEFAULT 'Grade A',
      harvest_date TEXT NOT NULL,
      location TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      min_price_per_quintal REAL NOT NULL,
      current_highest_bid REAL NOT NULL DEFAULT 0,
      highest_bidder_id INTEGER REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'sold', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount_per_quintal REAL NOT NULL,
      total_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'accepted', 'rejected', 'outbid')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL REFERENCES listings(id),
      bid_id INTEGER NOT NULL REFERENCES bids(id),
      farmer_id INTEGER NOT NULL REFERENCES users(id),
      buyer_id INTEGER NOT NULL REFERENCES users(id),
      crop_name TEXT NOT NULL,
      quantity_quintals REAL NOT NULL,
      price_per_quintal REAL NOT NULL,
      total_amount REAL NOT NULL,
      receipt_code TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      balance REAL NOT NULL DEFAULT 0,
      low_balance_threshold REAL NOT NULL DEFAULT 15000,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      wallet_id INTEGER NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('deposit', 'debit', 'credit')),
      amount REAL NOT NULL,
      description TEXT NOT NULL,
      reference_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reward_points (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farmer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      points INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('tools', 'seeds', 'fertilizers', 'company_offer')),
      partner_company TEXT NOT NULL DEFAULT 'AgriConnect Partner',
      description TEXT NOT NULL,
      points_cost INTEGER NOT NULL,
      mrp_inr REAL NOT NULL,
      discount_percent INTEGER NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 25
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      farmer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      points_spent INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      crop_name TEXT NOT NULL,
      market_name TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'Karnataka',
      date TEXT NOT NULL,
      modal_price REAL NOT NULL,
      min_price REAL NOT NULL,
      max_price REAL NOT NULL,
      arrivals_tonnes REAL NOT NULL DEFAULT 40
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      phone TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bank_loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      bank_name TEXT NOT NULL,
      scheme_name TEXT NOT NULL,
      purpose TEXT NOT NULL,
      crop_collateral TEXT NOT NULL DEFAULT '',
      amount_inr REAL NOT NULL,
      tenure_months INTEGER NOT NULL,
      interest_rate_pct REAL NOT NULL,
      monthly_emi_inr REAL NOT NULL,
      total_repayable_inr REAL NOT NULL,
      amount_repaid_inr REAL NOT NULL DEFAULT 0,
      reference_code TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL DEFAULT 'disbursed' CHECK(status IN ('pending', 'approved', 'disbursed', 'repaid', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_qr_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      upi_id TEXT NOT NULL DEFAULT '',
      qr_code_payload TEXT NOT NULL DEFAULT '',
      qr_label TEXT NOT NULL DEFAULT '',
      qr_image_data TEXT NOT NULL DEFAULT '',
      qr_linked INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS translation_cache (
      cache_key TEXT PRIMARY KEY,
      language_code TEXT NOT NULL,
      translations_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function seedDatabase(): void {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (userCount.c > 0) {
    return;
  }

  // 1. Seed Users: 1 Farmer, 3 Buyers, 1 Admin
  const insertUser = db.prepare(
    'INSERT INTO users (name, phone, role, language, location) VALUES (?, ?, ?, ?, ?)'
  );
  const farmerRes = insertUser.run('Ramesh Gowda', '9876543210', 'farmer', 'kn', 'Kolar, Karnataka');
  const buyer1Res = insertUser.run('Ananya Sharma', '9111111111', 'buyer', 'en', 'Bengaluru, Karnataka');
  const buyer2Res = insertUser.run('Vikram Patil', '9222222222', 'buyer', 'hi', 'Hubballi, Karnataka');
  const buyer3Res = insertUser.run('Suresh Nair', '9333333333', 'buyer', 'en', 'Mysuru, Karnataka');
  insertUser.run('Kavita Rao', '9000000000', 'admin', 'en', 'Bengaluru APMC HQ');

  const farmerId = Number(farmerRes.lastInsertRowid);
  const buyer1Id = Number(buyer1Res.lastInsertRowid);
  const buyer2Id = Number(buyer2Res.lastInsertRowid);
  const buyer3Id = Number(buyer3Res.lastInsertRowid);

  // Farmer & Buyer profiles
  db.prepare(
    'INSERT INTO farmers (user_id, farm_size_acres, primary_crops, upi_id, profile_completed) VALUES (?, ?, ?, ?, ?)'
  ).run(farmerId, 6.5, 'Tomato, Red Onion, Finger Millet', 'ramesh.gowda@upi', 1);

  const insertBuyer = db.prepare(
    'INSERT INTO buyers (user_id, business_name, gst_number, preferred_crops) VALUES (?, ?, ?, ?)'
  );
  insertBuyer.run(buyer1Id, 'FreshMart Wholesale Pvt Ltd', '29AABCF1234K1Z5', 'Tomato, Onion, Chilli');
  insertBuyer.run(buyer2Id, 'Deccan Agro Traders', '29BBBCD5678L1Z2', 'Paddy, Ragi, Turmeric');
  insertBuyer.run(buyer3Id, 'Metro Mandi Exports', '29CCCMM9012M1Z9', 'Turmeric, Tomato, Paddy');

  // Wallets for buyers (and farmer settlement wallet)
  const insertWallet = db.prepare(
    'INSERT INTO wallets (user_id, balance, low_balance_threshold) VALUES (?, ?, ?)'
  );
  const wFarmer = Number(insertWallet.run(farmerId, 48500, 5000).lastInsertRowid);
  const wB1 = Number(insertWallet.run(buyer1Id, 185000, 20000).lastInsertRowid);
  const wB2 = Number(insertWallet.run(buyer2Id, 240000, 20000).lastInsertRowid);
  const wB3 = Number(insertWallet.run(buyer3Id, 12500, 15000).lastInsertRowid); // Low balance demo alert!

  const insertWTx = db.prepare(
    'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertWTx.run(wB1, buyer1Id, 'deposit', 185000, 'Initial sandbox wallet top-up', 'SBX-INIT-101');
  insertWTx.run(wB2, buyer2Id, 'deposit', 240000, 'Initial sandbox wallet top-up', 'SBX-INIT-102');
  insertWTx.run(wB3, buyer3Id, 'deposit', 12500, 'Initial sandbox wallet top-up', 'SBX-INIT-103');
  insertWTx.run(wFarmer, farmerId, 'credit', 48500, 'Previous mandi settlement payout', 'TXN-SEED-001');

  // Reward points for farmer
  const insertPts = db.prepare('INSERT INTO reward_points (farmer_id, points, reason) VALUES (?, ?, ?)');
  insertPts.run(farmerId, 150, 'Free farmer registration welcome bonus');
  insertPts.run(farmerId, 100, 'Completed farm & UPI verification profile');
  insertPts.run(farmerId, 200, 'Listed verified Grade A crops on AgriConnect');

  // Seed Listings using our generated local images
  const insertListing = db.prepare(`
    INSERT INTO listings (
      farmer_id, crop_name, variety, quantity_quintals, quality_grade,
      harvest_date, location, image_url, min_price_per_quintal,
      current_highest_bid, highest_bidder_id, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const l1 = Number(
    insertListing.run(
      farmerId,
      'Tomato',
      'Nattu Hybrid',
      35,
      'Grade A',
      '2026-11-28',
      'Kolar, Karnataka',
      '/src/assets/images/crop_tomato_crate_1796034882349.jpg',
      2100,
      2450,
      buyer1Id,
      'open'
    ).lastInsertRowid
  );

  const l2 = Number(
    insertListing.run(
      farmerId,
      'Onion',
      'Nashik Red',
      50,
      'Export Quality',
      '2026-11-27',
      'Hubballi, Karnataka',
      '/src/assets/images/crop_onion_sacks_1796034881279.jpg',
      2600,
      2850,
      buyer2Id,
      'open'
    ).lastInsertRowid
  );

  const l3 = Number(
    insertListing.run(
      farmerId,
      'Paddy',
      'Sona Masoori',
      80,
      'Grade A',
      '2026-11-25',
      'Mandya, Karnataka',
      '/src/assets/images/crop_paddy_rice_1796034882603.jpg',
      2950,
      3150,
      buyer2Id,
      'open'
    ).lastInsertRowid
  );

  const l4 = Number(
    insertListing.run(
      farmerId,
      'Turmeric',
      'Erode Salem Finger',
      25,
      'Organic',
      '2026-11-24',
      'Chamarajanagar, Karnataka',
      '/src/assets/images/crop_turmeric_ragi_1796034883119.jpg',
      11500,
      0,
      null,
      'open'
    ).lastInsertRowid
  );

  const l5 = Number(
    insertListing.run(
      farmerId,
      'Ragi',
      'GPU-28 Finger Millet',
      45,
      'Organic',
      '2026-11-22',
      'Tumakuru, Karnataka',
      '/src/assets/images/crop_turmeric_ragi_1796034883119.jpg',
      3400,
      3620,
      buyer1Id,
      'sold'
    ).lastInsertRowid
  );

  // Seed Bids
  const insertBid = db.prepare(
    'INSERT INTO bids (listing_id, buyer_id, amount_per_quintal, total_amount, status) VALUES (?, ?, ?, ?, ?)'
  );
  insertBid.run(l1, buyer2Id, 2250, 2250 * 35, 'outbid');
  insertBid.run(l1, buyer1Id, 2450, 2450 * 35, 'active');

  insertBid.run(l2, buyer1Id, 2720, 2720 * 50, 'outbid');
  insertBid.run(l2, buyer2Id, 2850, 2850 * 50, 'active');

  insertBid.run(l3, buyer2Id, 3150, 3150 * 80, 'active');

  const soldBidId = Number(insertBid.run(l5, buyer1Id, 3620, 3620 * 45, 'accepted').lastInsertRowid);

  // Seed 1 completed transaction
  db.prepare(`
    INSERT INTO transactions (
      listing_id, bid_id, farmer_id, buyer_id, crop_name,
      quantity_quintals, price_per_quintal, total_amount, receipt_code
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(l5, soldBidId, farmerId, buyer1Id, 'Ragi', 45, 3620, 3620 * 45, 'AGRI-RCPT-9041');

  // Seed Equipment & Partner Offers Marketplace
  const insertProd = db.prepare(`
    INSERT INTO products (name, category, partner_company, description, points_cost, mrp_inr, discount_percent, stock)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertProd.run('16L Solar Knapsack Sprayer', 'tools', 'KisanTech Agro', 'Battery + solar powered mist sprayer with 4 nozzles.', 350, 3800, 35, 18);
  insertProd.run('Arka Rakshak Hybrid Tomato Seeds (500g)', 'seeds', 'IIHR Seed Corp', 'Triple disease-resistant high-yield tomato seeds.', 120, 1250, 40, 40);
  insertProd.run('Nano Urea + Micronutrient Kit (2L)', 'fertilizers', 'IFFCO Cooperative', 'Foliar spray fertilizer boosting vegetable fruiting.', 160, 1400, 30, 35);
  insertProd.run('Drip Irrigation Starter Kit (1 Acre)', 'tools', 'Jain Irrigation Partner', 'Complete inline drip lines with venturi injector.', 650, 8900, 25, 10);
  insertProd.run('Mahindra Agri Service 25% Off Voucher', 'company_offer', 'Mahindra Farm Division', 'Redeemable voucher on tractor servicing & spares.', 200, 2500, 25, 50);
  insertProd.run('Digital Moisture & pH Soil Meter', 'tools', 'Bharat Agri Instruments', 'Instant 3-in-1 soil probe for grain & vegetable plots.', 180, 1650, 30, 22);
  insertProd.run('Heavy-Duty HDPE Harvest Tarpaulin (18x15 ft)', 'tools', 'TufTarp India', 'Waterproof UV-stabilized drying sheet for paddy & ragi.', 140, 1300, 25, 30);
  insertProd.run('Bio-Potash & Rhizobium Soil Pack (10kg)', 'fertilizers', 'Coromandel Organics', 'Organic root booster for turmeric, onion, and millets.', 110, 950, 20, 45);

  // Seed Agmarknet-style Price History (14 days across multiple mandis)
  const insertPrice = db.prepare(`
    INSERT INTO price_history (crop_name, market_name, state, date, modal_price, min_price, max_price, arrivals_tonnes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const cropsMarkets: Array<{
    crop: string;
    markets: Array<{ name: string; base: number; slope: number }>;
  }> = [
    {
      crop: 'Tomato',
      markets: [
        { name: 'Kolar APMC', base: 2050, slope: 35 },
        { name: 'Bengaluru KR Market', base: 2280, slope: 42 },
        { name: 'Mysuru Bandipalya', base: 2140, slope: 28 },
        { name: 'Hubballi APMC', base: 1980, slope: 22 },
      ],
    },
    {
      crop: 'Onion',
      markets: [
        { name: 'Hubballi APMC', base: 2520, slope: 26 },
        { name: 'Bengaluru Yeshwanthpur', base: 2760, slope: 38 },
        { name: 'Belagavi APMC', base: 2490, slope: 18 },
        { name: 'Davanagere APMC', base: 2580, slope: 21 },
      ],
    },
    {
      crop: 'Paddy',
      markets: [
        { name: 'Mandya APMC', base: 2890, slope: 20 },
        { name: 'Davanagere APMC', base: 2980, slope: 25 },
        { name: 'Raichur APMC', base: 3060, slope: 31 },
        { name: 'Mysuru Bandipalya', base: 2920, slope: 18 },
      ],
    },
    {
      crop: 'Turmeric',
      markets: [
        { name: 'Chamarajanagar APMC', base: 11200, slope: 95 },
        { name: 'Erode Mandi', base: 12100, slope: 120 },
        { name: 'Mysuru Bandipalya', base: 11450, slope: 80 },
      ],
    },
    {
      crop: 'Ragi',
      markets: [
        { name: 'Tumakuru APMC', base: 3320, slope: 24 },
        { name: 'Bengaluru Yeshwanthpur', base: 3560, slope: 32 },
        { name: 'Mandya APMC', base: 3390, slope: 20 },
      ],
    },
  ];

  // Generate 14 daily records ending 2026-11-30
  for (const cm of cropsMarkets) {
    for (const m of cm.markets) {
      for (let dayOffset = 13; dayOffset >= 0; dayOffset--) {
        const d = new Date(Date.UTC(2026, 10, 30 - dayOffset));
        const dateStr = d.toISOString().slice(0, 10);
        const step = 13 - dayOffset;
        // Deterministic realistic daily mandi fluctuation
        const wave = Math.round(Math.sin(step * 0.9 + m.base * 0.01) * (m.base * 0.025));
        const modal = Math.round(m.base + step * m.slope + wave);
        const minP = Math.round(modal * 0.91);
        const maxP = Math.round(modal * 1.08);
        const arrivals = Math.round(35 + (step % 5) * 8 + (m.base % 17));
        insertPrice.run(cm.crop, m.name, 'Karnataka', dateStr, modal, minP, maxP, arrivals);
      }
    }
  }

  // Initial notifications
  const insertNotif = db.prepare('INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)');
  insertNotif.run(farmerId, 'Welcome to AgriConnect AI', 'Your Kolar farm profile is verified. You earned 450 reward points!');
  insertNotif.run(buyer3Id, 'Low Wallet Balance Alert', 'Your wallet balance (₹12,500) is below ₹15,000. Top up in Sandbox Wallet before bidding.');
}

/**
 * Simple least-squares linear regression price predictor (mirrors /ml/train_model.py).
 * Returns historical series, 7-day forecast, trend %, and best recommended market.
 */
export function getMarketAnalysis(cropName: string) {
  const rows = db
    .prepare(
      `SELECT market_name, date, modal_price, min_price, max_price, arrivals_tonnes
       FROM price_history
       WHERE LOWER(crop_name) = LOWER(?)
       ORDER BY date ASC`
    )
    .all(cropName) as Array<{
    market_name: string;
    date: string;
    modal_price: number;
    min_price: number;
    max_price: number;
    arrivals_tonnes: number;
  }>;

  if (rows.length === 0) {
    return null;
  }

  const byMarket: Record<string, typeof rows> = {};
  for (const r of rows) {
    if (!byMarket[r.market_name]) byMarket[r.market_name] = [];
    byMarket[r.market_name].push(r);
  }

  const marketComparisons = Object.entries(byMarket).map(([marketName, series]) => {
    const n = series.length;
    // Linear regression: y = a + b * x
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    series.forEach((pt, idx) => {
      sumX += idx;
      sumY += pt.modal_price;
      sumXY += idx * pt.modal_price;
      sumXX += idx * idx;
    });
    const denom = n * sumXX - sumX * sumX || 1;
    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;

    const latest = series[n - 1];
    const previous = series[Math.max(0, n - 2)];
    const predicted7d = Math.round(intercept + slope * (n - 1 + 7));
    const trendPct = Number((((predicted7d - latest.modal_price) / latest.modal_price) * 100).toFixed(2));
    const dayChangePct = Number((((latest.modal_price - previous.modal_price) / previous.modal_price) * 100).toFixed(2));

    const forecastSeries = Array.from({ length: 7 }, (_, i) => {
      const baseDate = new Date(latest.date + 'T00:00:00Z');
      baseDate.setUTCDate(baseDate.getUTCDate() + i + 1);
      return {
        date: baseDate.toISOString().slice(0, 10),
        predicted_price: Math.round(intercept + slope * (n + i)),
      };
    });

    return {
      market_name: marketName,
      current_modal_price: latest.modal_price,
      min_price: latest.min_price,
      max_price: latest.max_price,
      arrivals_tonnes: latest.arrivals_tonnes,
      day_change_pct: dayChangePct,
      predicted_7d_price: predicted7d,
      trend_pct: trendPct,
      direction: trendPct >= 0 ? 'rising' : 'softening',
      history: series,
      forecast: forecastSeries,
    };
  });

  marketComparisons.sort((a, b) => b.predicted_7d_price - a.predicted_7d_price);
  const recommended = marketComparisons[0];
  const avgCurrent = Math.round(
    marketComparisons.reduce((acc, m) => acc + m.current_modal_price, 0) / marketComparisons.length
  );

  return {
    crop_name: rows[0] ? cropName : cropName,
    average_current_price: avgCurrent,
    recommended_market: recommended,
    markets: marketComparisons,
  };
}
