import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { db, getMarketAnalysis, initSchema, seedDatabase } from './src/server/db.ts';
import { runAgriAdvisorChat, transcribeAudioWithGemini, translateUiBundle } from './src/server/gemini.ts';

// Initialize SQLite schema and seed demo records on boot
initSchema();
seedDatabase();

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

interface AuthUser {
  id: number;
  name: string;
  phone: string;
  role: 'farmer' | 'buyer' | 'admin';
  language: string;
  location: string;
}

interface AuthRequest extends Request {
  user?: AuthUser;
}

function signToken(user: AuthUser): string {
  return jwt.sign(
    { id: user.id, role: user.role, phone: user.phone, name: user.name },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function getUserById(userId: number): AuthUser | undefined {
  return db
    .prepare('SELECT id, name, phone, role, language, location FROM users WHERE id = ?')
    .get(userId) as AuthUser | undefined;
}

function authMiddleware(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: number };
    const user = getUserById(decoded.id);
    if (!user) {
      res.status(401).json({ error: 'User account not found' });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles: Array<'farmer' | 'buyer' | 'admin'>) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: `Access restricted to ${roles.join(' / ')}` });
      return;
    }
    next();
  };
}

function getFarmerPointsBalance(farmerId: number): number {
  const earned = db
    .prepare('SELECT COALESCE(SUM(points), 0) as total FROM reward_points WHERE farmer_id = ?')
    .get(farmerId) as { total: number };
  const spent = db
    .prepare('SELECT COALESCE(SUM(points_spent), 0) as total FROM orders WHERE farmer_id = ?')
    .get(farmerId) as { total: number };
  return earned.total - spent.total;
}

function createNotification(io: SocketIOServer, userId: number, title: string, message: string) {
  const res = db
    .prepare('INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)')
    .run(userId, title, message);
  const notif = db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(Number(res.lastInsertRowid));
  io.to(`user:${userId}`).emit('notification:new', notif);
  return notif;
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  app.use(express.json({ limit: '10mb' }));

  // Socket.IO room management for live bidding & user notifications
  io.on('connection', (socket) => {
    socket.on('join_listing', (listingId: number | string) => {
      socket.join(`listing:${listingId}`);
    });
    socket.on('leave_listing', (listingId: number | string) => {
      socket.leave(`listing:${listingId}`);
    });
    socket.on('join_user', (userId: number | string) => {
      socket.join(`user:${userId}`);
    });
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'AgriConnect AI', timestamp: new Date().toISOString() });
  });

  // ── 1. AUTH ROUTES ──────────────────────────────────────────────────────────
  app.post('/api/auth/request-otp', (req, res) => {
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    if (phone.length < 10) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = Date.now() + 5 * 60 * 1000;
    db.prepare(
      'INSERT INTO otp_codes (phone, code, expires_at) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET code = excluded.code, expires_at = excluded.expires_at'
    ).run(phone, code, expiresAt);

    console.log(`[AgriConnect Demo OTP] Phone: ${phone} -> OTP: ${code}`);
    const existing = db.prepare('SELECT id, name, role FROM users WHERE phone = ?').get(phone);
    res.json({
      message: 'OTP sent (demo mode)',
      demo_otp: code,
      user_exists: Boolean(existing),
      existing_user: existing || null,
    });
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    const otp = String(req.body?.otp || '').trim();
    const row = db.prepare('SELECT code, expires_at FROM otp_codes WHERE phone = ?').get(phone) as
      | { code: string; expires_at: number }
      | undefined;

    if (!row || row.code !== otp || Date.now() > row.expires_at) {
      res.status(400).json({ error: 'Invalid or expired OTP code.' });
      return;
    }
    db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(phone);
    const user = db
      .prepare('SELECT id, name, phone, role, language, location FROM users WHERE phone = ?')
      .get(phone) as AuthUser | undefined;

    if (!user) {
      res.status(404).json({ error: 'Account not found. Please complete registration.' });
      return;
    }
    res.json({ token: signToken(user), user });
  });

  app.post('/api/auth/register-farmer', (req, res) => {
    const { name, phone, language = 'en', location = 'Karnataka', farm_size_acres = 3, primary_crops = 'Tomato, Onion', otp } =
      req.body || {};
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (!name || cleanPhone.length < 10) {
      res.status(400).json({ error: 'Name and 10-digit mobile number are required.' });
      return;
    }
    if (otp) {
      const otpRow = db.prepare('SELECT code, expires_at FROM otp_codes WHERE phone = ?').get(cleanPhone) as
        | { code: string; expires_at: number }
        | undefined;
      if (!otpRow || otpRow.code !== String(otp) || Date.now() > otpRow.expires_at) {
        res.status(400).json({ error: 'Invalid or expired OTP.' });
        return;
      }
      db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(cleanPhone);
    }
    const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(cleanPhone);
    if (existing) {
      res.status(409).json({ error: 'Mobile number already registered. Please sign in with OTP.' });
      return;
    }

    const userRes = db
      .prepare('INSERT INTO users (name, phone, role, language, location) VALUES (?, ?, ?, ?, ?)')
      .run(String(name).trim(), cleanPhone, 'farmer', String(language), String(location));
    const userId = Number(userRes.lastInsertRowid);

    db.prepare(
      'INSERT INTO farmers (user_id, farm_size_acres, primary_crops, profile_completed) VALUES (?, ?, ?, ?)'
    ).run(userId, Number(farm_size_acres) || 2.5, String(primary_crops), 0);

    db.prepare('INSERT INTO wallets (user_id, balance, low_balance_threshold) VALUES (?, ?, ?)').run(userId, 0, 1000);
    db.prepare('INSERT INTO reward_points (farmer_id, points, reason) VALUES (?, ?, ?)').run(
      userId,
      150,
      'Free farmer registration welcome bonus'
    );
    createNotification(io, userId, 'Welcome to AgriConnect AI', 'Free farmer account created! You earned 150 reward points.');

    const user = getUserById(userId)!;
    res.status(201).json({ token: signToken(user), user });
  });

  app.post('/api/auth/register-buyer', (req, res) => {
    const { name, phone, business_name, location = 'Bengaluru', language = 'en', gst_number = '', otp } = req.body || {};
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (!name || !business_name || cleanPhone.length < 10) {
      res.status(400).json({ error: 'Name, business name, and 10-digit phone are required.' });
      return;
    }
    if (otp) {
      const otpRow = db.prepare('SELECT code, expires_at FROM otp_codes WHERE phone = ?').get(cleanPhone) as
        | { code: string; expires_at: number }
        | undefined;
      if (!otpRow || otpRow.code !== String(otp) || Date.now() > otpRow.expires_at) {
        res.status(400).json({ error: 'Invalid or expired OTP.' });
        return;
      }
      db.prepare('DELETE FROM otp_codes WHERE phone = ?').run(cleanPhone);
    }
    const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(cleanPhone);
    if (existing) {
      res.status(409).json({ error: 'Mobile number already registered.' });
      return;
    }

    const userRes = db
      .prepare('INSERT INTO users (name, phone, role, language, location) VALUES (?, ?, ?, ?, ?)')
      .run(String(name).trim(), cleanPhone, 'buyer', String(language), String(location));
    const userId = Number(userRes.lastInsertRowid);

    db.prepare('INSERT INTO buyers (user_id, business_name, gst_number) VALUES (?, ?, ?)').run(
      userId,
      String(business_name).trim(),
      String(gst_number).trim()
    );

    const wRes = db
      .prepare('INSERT INTO wallets (user_id, balance, low_balance_threshold) VALUES (?, ?, ?)')
      .run(userId, 100000, 15000);
    db.prepare(
      'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(Number(wRes.lastInsertRowid), userId, 'deposit', 100000, 'Welcome sandbox buyer credit', `SBX-NEW-${userId}`);

    const user = getUserById(userId)!;
    res.status(201).json({ token: signToken(user), user });
  });

  // Quick Demo Login for seeded accounts (evaluators can switch between Farmer, 3 Buyers, Admin)
  app.post('/api/auth/demo-login', (req, res) => {
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    const user = db
      .prepare('SELECT id, name, phone, role, language, location FROM users WHERE phone = ?')
      .get(phone) as AuthUser | undefined;
    if (!user) {
      res.status(404).json({ error: 'Demo user not found' });
      return;
    }
    res.json({ token: signToken(user), user });
  });

  app.get('/api/auth/demo-users', (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.id, u.name, u.phone, u.role, u.language, u.location,
                b.business_name, w.balance as wallet_balance
         FROM users u
         LEFT JOIN buyers b ON b.user_id = u.id
         LEFT JOIN wallets w ON w.user_id = u.id
         WHERE u.phone IN ('9876543210','9111111111','9222222222','9333333333','9000000000')
         ORDER BY u.id ASC`
      )
      .all();
    res.json({ users });
  });

  function getResolvedQrProfile(userId: number, userName: string, role: string) {
    const existing = db
      .prepare('SELECT * FROM user_qr_profiles WHERE user_id = ?')
      .get(userId) as
      | {
          user_id: number;
          upi_id: string;
          qr_code_payload: string;
          qr_label: string;
          qr_image_data: string;
          qr_linked: number;
          updated_at: string;
        }
      | undefined;
    if (existing) return existing;

    if (role === 'farmer') {
      const farmer = db.prepare('SELECT upi_id FROM farmers WHERE user_id = ?').get(userId) as
        | { upi_id: string }
        | undefined;
      if (farmer?.upi_id) {
        return {
          user_id: userId,
          upi_id: farmer.upi_id,
          qr_code_payload: `upi://pay?pa=${encodeURIComponent(farmer.upi_id)}&pn=${encodeURIComponent(userName)}&cu=INR`,
          qr_label: 'Farmer Settlement UPI QR',
          qr_image_data: '',
          qr_linked: 1,
        };
      }
    }

    return {
      user_id: userId,
      upi_id: '',
      qr_code_payload: '',
      qr_label: '',
      qr_image_data: '',
      qr_linked: 0,
    };
  }

  app.get('/api/auth/me', authMiddleware, (req: AuthRequest, res) => {
    const u = req.user!;
    const farmerProfile = u.role === 'farmer' ? db.prepare('SELECT * FROM farmers WHERE user_id = ?').get(u.id) : null;
    const buyerProfile = u.role === 'buyer' ? db.prepare('SELECT * FROM buyers WHERE user_id = ?').get(u.id) : null;
    const qrProfile = getResolvedQrProfile(u.id, u.name, u.role);
    const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(u.id);
    const points = u.role === 'farmer' ? getFarmerPointsBalance(u.id) : 0;
    res.json({ user: u, farmerProfile, buyerProfile, qrProfile, wallet, points });
  });

  app.get('/api/profile', authMiddleware, (req: AuthRequest, res) => {
    const u = req.user!;
    const farmerProfile = u.role === 'farmer' ? db.prepare('SELECT * FROM farmers WHERE user_id = ?').get(u.id) : null;
    const buyerProfile = u.role === 'buyer' ? db.prepare('SELECT * FROM buyers WHERE user_id = ?').get(u.id) : null;
    const qrProfile = getResolvedQrProfile(u.id, u.name, u.role);
    res.json({ user: u, farmerProfile, buyerProfile, qrProfile });
  });

  app.put('/api/profile', authMiddleware, (req: AuthRequest, res) => {
    const u = req.user!;
    const body = req.body || {};
    const name = String(body.name || u.name).trim().slice(0, 120);
    const location = String(body.location || u.location).trim().slice(0, 140);
    const language = String(body.language || u.language).trim().slice(0, 16);

    if (!name) {
      res.status(400).json({ error: 'Name cannot be empty.' });
      return;
    }

    const upiId = String(body.upi_id ?? '').trim().slice(0, 100);
    const qrLabel = String(body.qr_label ?? '').trim().slice(0, 100);
    const rawPayload = String(body.qr_code_payload ?? '').trim().slice(0, 600);
    const qrImageData = String(body.qr_image_data ?? '').trim();

    if (rawPayload && /^(javascript|vbscript|data:text\/html)/i.test(rawPayload)) {
      res.status(400).json({ error: 'Invalid QR code payload.' });
      return;
    }
    if (
      qrImageData &&
      (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(qrImageData) || qrImageData.length > 2_500_000)
    ) {
      res.status(400).json({ error: 'QR image must be a valid PNG, JPG, or WebP image under 2MB.' });
      return;
    }

    const resolvedPayload =
      rawPayload ||
      (upiId ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(name)}&cu=INR` : '');
    const qrLinked = resolvedPayload || qrImageData ? 1 : 0;

    let bonusPoints = 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE users SET name = ?, location = ?, language = ? WHERE id = ?').run(
        name,
        location,
        language,
        u.id
      );

      if (u.role === 'farmer') {
        const existingFarmer = db
          .prepare('SELECT profile_completed FROM farmers WHERE user_id = ?')
          .get(u.id) as { profile_completed: number } | undefined;
        const acres = Math.max(0.01, Number(body.farm_size_acres) || 2.5);
        const primaryCrops = String(body.primary_crops ?? 'Tomato, Onion').trim().slice(0, 200);

        if (existingFarmer) {
          db.prepare(
            'UPDATE farmers SET farm_size_acres = ?, primary_crops = ?, upi_id = ?, profile_completed = 1 WHERE user_id = ?'
          ).run(acres, primaryCrops, upiId, u.id);
        } else {
          db.prepare(
            'INSERT INTO farmers (user_id, farm_size_acres, primary_crops, upi_id, profile_completed) VALUES (?, ?, ?, ?, 1)'
          ).run(u.id, acres, primaryCrops, upiId);
        }

        if (existingFarmer && existingFarmer.profile_completed === 0) {
          bonusPoints = 100;
          db.prepare('INSERT INTO reward_points (farmer_id, points, reason) VALUES (?, ?, ?)').run(
            u.id,
            100,
            'Completed profile & linked settlement QR'
          );
        }
      } else if (u.role === 'buyer') {
        const businessName = String(body.business_name ?? '').trim().slice(0, 140);
        const gstNumber = String(body.gst_number ?? '').trim().slice(0, 40);
        const preferredCrops = String(body.preferred_crops ?? 'Tomato, Onion, Paddy').trim().slice(0, 200);
        const existingBuyer = db.prepare('SELECT id FROM buyers WHERE user_id = ?').get(u.id);
        if (existingBuyer) {
          db.prepare(
            'UPDATE buyers SET business_name = COALESCE(NULLIF(?, \'\'), business_name), gst_number = ?, preferred_crops = ? WHERE user_id = ?'
          ).run(businessName, gstNumber, preferredCrops, u.id);
        } else {
          db.prepare(
            'INSERT INTO buyers (user_id, business_name, gst_number, preferred_crops) VALUES (?, ?, ?, ?)'
          ).run(u.id, businessName || name, gstNumber, preferredCrops);
        }
      }

      db.prepare(
        `INSERT INTO user_qr_profiles (user_id, upi_id, qr_code_payload, qr_label, qr_image_data, qr_linked, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
           upi_id = excluded.upi_id,
           qr_code_payload = excluded.qr_code_payload,
           qr_label = excluded.qr_label,
           qr_image_data = excluded.qr_image_data,
           qr_linked = excluded.qr_linked,
           updated_at = datetime('now')`
      ).run(u.id, upiId, resolvedPayload, qrLabel || `${name} QR`, qrImageData, qrLinked);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updatedUser = getUserById(u.id)!;
    const farmerProfile = u.role === 'farmer' ? db.prepare('SELECT * FROM farmers WHERE user_id = ?').get(u.id) : null;
    const buyerProfile = u.role === 'buyer' ? db.prepare('SELECT * FROM buyers WHERE user_id = ?').get(u.id) : null;
    const qrProfile = getResolvedQrProfile(u.id, updatedUser.name, u.role);

    createNotification(
      io,
      u.id,
      qrLinked ? 'Profile Saved & QR Linked' : 'Profile Updated',
      qrLinked
        ? `Your profile and payment QR (${upiId || qrProfile.qr_label}) are now linked.${bonusPoints > 0 ? ` +${bonusPoints} pts awarded!` : ''}`
        : `Your profile details were updated.${bonusPoints > 0 ? ` +${bonusPoints} pts awarded!` : ''}`
    );

    res.json({
      user: updatedUser,
      farmerProfile,
      buyerProfile,
      qrProfile,
      bonus_points: bonusPoints,
    });
  });

  app.post('/api/profile/unlink-qr', authMiddleware, (req: AuthRequest, res) => {
    db.prepare(
      `INSERT INTO user_qr_profiles (user_id, upi_id, qr_code_payload, qr_label, qr_image_data, qr_linked, updated_at)
       VALUES (?, '', '', '', '', 0, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         qr_code_payload = '',
         qr_image_data = '',
         qr_linked = 0,
         updated_at = datetime('now')`
    ).run(req.user!.id);
    res.json({ qrProfile: getResolvedQrProfile(req.user!.id, req.user!.name, req.user!.role) });
  });

  app.patch('/api/auth/language', authMiddleware, (req: AuthRequest, res) => {
    const lang = String(req.body?.language || 'en');
    db.prepare('UPDATE users SET language = ? WHERE id = ?').run(lang, req.user!.id);
    res.json({ language: lang });
  });

  // ── 2. LISTINGS & FARMER ROUTES ─────────────────────────────────────────────
  app.get('/api/listings', (req, res) => {
    const crop = String(req.query.crop || '').trim();
    const location = String(req.query.location || '').trim();
    const quality = String(req.query.quality || '').trim();
    const status = String(req.query.status || '').trim();
    const minQty = Number(req.query.min_qty || 0);

    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (crop) {
      clauses.push('LOWER(l.crop_name) LIKE LOWER(?)');
      params.push(`%${crop}%`);
    }
    if (location) {
      clauses.push('LOWER(l.location) LIKE LOWER(?)');
      params.push(`%${location}%`);
    }
    if (quality) {
      clauses.push('l.quality_grade = ?');
      params.push(quality);
    }
    if (status) {
      clauses.push('l.status = ?');
      params.push(status);
    }
    if (minQty > 0) {
      clauses.push('l.quantity_quintals >= ?');
      params.push(minQty);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const listings = db
      .prepare(
        `SELECT l.*, u.name as farmer_name, u.phone as farmer_phone,
                hb.name as highest_bidder_name,
                (SELECT COUNT(*) FROM bids b WHERE b.listing_id = l.id) as bid_count
         FROM listings l
         JOIN users u ON l.farmer_id = u.id
         LEFT JOIN users hb ON l.highest_bidder_id = hb.id
         ${whereSql}
         ORDER BY CASE WHEN l.status = 'open' THEN 0 ELSE 1 END, l.id DESC`
      )
      .all(...params);

    res.json({ listings });
  });

  app.get('/api/listings/:id', (req, res) => {
    const id = Number(req.params.id);
    const listing = db
      .prepare(
        `SELECT l.*, u.name as farmer_name, u.phone as farmer_phone, u.location as farmer_location,
                hb.name as highest_bidder_name
         FROM listings l
         JOIN users u ON l.farmer_id = u.id
         LEFT JOIN users hb ON l.highest_bidder_id = hb.id
         WHERE l.id = ?`
      )
      .get(id);
    if (!listing) {
      res.status(404).json({ error: 'Listing not found' });
      return;
    }
    const bids = db
      .prepare(
        `SELECT b.*, u.name as buyer_name, bu.business_name
         FROM bids b
         JOIN users u ON b.buyer_id = u.id
         LEFT JOIN buyers bu ON bu.user_id = u.id
         WHERE b.listing_id = ?
         ORDER BY b.amount_per_quintal DESC, b.id DESC`
      )
      .all(id);
    res.json({ listing, bids });
  });

  app.post('/api/listings', authMiddleware, requireRole('farmer', 'admin'), (req: AuthRequest, res) => {
    const {
      crop_name,
      variety = 'Standard',
      quantity_quintals,
      quality_grade = 'Grade A',
      harvest_date,
      location,
      image_url = '',
      min_price_per_quintal,
    } = req.body || {};

    const qty = Number(quantity_quintals);
    const minPrice = Number(min_price_per_quintal);
    if (!crop_name || qty <= 0 || minPrice <= 0 || !harvest_date) {
      res.status(400).json({ error: 'Crop name, positive quantity, harvest date, and minimum price are required.' });
      return;
    }

    // Preserve uploaded/selected image URL, or leave empty when no photo is added
    const resolvedImage = String(image_url || '').trim();

    const result = db
      .prepare(
        `INSERT INTO listings (
          farmer_id, crop_name, variety, quantity_quintals, quality_grade,
          harvest_date, location, image_url, min_price_per_quintal, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
      )
      .run(
        req.user!.id,
        String(crop_name).trim(),
        String(variety).trim(),
        qty,
        String(quality_grade),
        String(harvest_date),
        String(location || req.user!.location),
        resolvedImage,
        minPrice
      );

    const listingId = Number(result.lastInsertRowid);
    // Award 75 reward points for creating a crop listing
    db.prepare('INSERT INTO reward_points (farmer_id, points, reason) VALUES (?, ?, ?)').run(
      req.user!.id,
      75,
      `Listed ${qty} qtl of ${crop_name} for live bidding`
    );

    const created = db
      .prepare(
        `SELECT l.*, u.name as farmer_name, 0 as bid_count
         FROM listings l JOIN users u ON l.farmer_id = u.id WHERE l.id = ?`
      )
      .get(listingId);

    io.emit('listing:created', created);
    res.status(201).json({ listing: created, points_awarded: 75 });
  });

  app.post('/api/farmers/profile', authMiddleware, requireRole('farmer'), (req: AuthRequest, res) => {
    const { farm_size_acres, primary_crops, upi_id } = req.body || {};
    const existing = db
      .prepare('SELECT profile_completed FROM farmers WHERE user_id = ?')
      .get(req.user!.id) as { profile_completed: number } | undefined;

    db.prepare(
      'UPDATE farmers SET farm_size_acres = ?, primary_crops = ?, upi_id = ?, profile_completed = 1 WHERE user_id = ?'
    ).run(Number(farm_size_acres) || 2.5, String(primary_crops || ''), String(upi_id || ''), req.user!.id);

    let bonus = 0;
    if (existing && existing.profile_completed === 0) {
      bonus = 100;
      db.prepare('INSERT INTO reward_points (farmer_id, points, reason) VALUES (?, ?, ?)').run(
        req.user!.id,
        100,
        'Completed farmer profile & UPI verification'
      );
      createNotification(io, req.user!.id, 'Profile Bonus Awarded', 'You earned +100 reward points for completing your profile.');
    }
    res.json({ updated: true, bonus_points: bonus });
  });

  app.get('/api/farmer/dashboard', authMiddleware, requireRole('farmer', 'admin'), (req: AuthRequest, res) => {
    const fid = req.user!.id;
    const listings = db
      .prepare(
        `SELECT l.*, hb.name as highest_bidder_name,
                (SELECT COUNT(*) FROM bids b WHERE b.listing_id = l.id AND b.status = 'active') as active_bids_count
         FROM listings l
         LEFT JOIN users hb ON l.highest_bidder_id = hb.id
         WHERE l.farmer_id = ?
         ORDER BY l.id DESC`
      )
      .all(fid);
    const deals = db
      .prepare(
        `SELECT t.*, b.name as buyer_name, bu.business_name
         FROM transactions t
         JOIN users b ON t.buyer_id = b.id
         LEFT JOIN buyers bu ON bu.user_id = b.id
         WHERE t.farmer_id = ?
         ORDER BY t.id DESC`
      )
      .all(fid);
    const points = getFarmerPointsBalance(fid);
    const pointsHistory = db
      .prepare('SELECT * FROM reward_points WHERE farmer_id = ? ORDER BY id DESC LIMIT 10')
      .all(fid);
    const profile = db.prepare('SELECT * FROM farmers WHERE user_id = ?').get(fid);
    const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(fid);
    res.json({ listings, deals, points, pointsHistory, profile, wallet });
  });

  // ── 3. BUYER WALLET & DASHBOARD ─────────────────────────────────────────────
  app.get('/api/buyer/dashboard', authMiddleware, requireRole('buyer', 'admin'), (req: AuthRequest, res) => {
    const bid = req.user!.id;
    const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(bid) as
      | { id: number; balance: number; low_balance_threshold: number }
      | undefined;
    const walletTransactions = db
      .prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 20')
      .all(bid);
    const myBids = db
      .prepare(
        `SELECT b.*, l.crop_name, l.quantity_quintals, l.location, l.status as listing_status, l.current_highest_bid
         FROM bids b
         JOIN listings l ON b.listing_id = l.id
         WHERE b.buyer_id = ?
         ORDER BY b.id DESC`
      )
      .all(bid);
    const deals = db
      .prepare(
        `SELECT t.*, f.name as farmer_name, f.phone as farmer_phone
         FROM transactions t
         JOIN users f ON t.farmer_id = f.id
         WHERE t.buyer_id = ?
         ORDER BY t.id DESC`
      )
      .all(bid);

    const lowBalanceAlert = wallet ? wallet.balance < wallet.low_balance_threshold : false;
    res.json({ wallet, walletTransactions, myBids, deals, lowBalanceAlert });
  });

  app.post('/api/wallet/add-funds', authMiddleware, (req: AuthRequest, res) => {
    const amount = Number(req.body?.amount || 0);
    const channel = String(req.body?.channel || 'upi_sandbox').trim();
    const customRef = String(req.body?.qr_reference || '').trim();
    if (amount <= 0 || amount > 5000000) {
      res.status(400).json({ error: 'Enter a valid sandbox amount between ₹1 and ₹50,00,000.' });
      return;
    }
    const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(req.user!.id) as
      | { id: number; balance: number }
      | undefined;
    if (!wallet) {
      res.status(404).json({ error: 'Wallet not found' });
      return;
    }
    const refId = customRef || (channel.startsWith('qr') ? `O2O-QR-${Date.now().toString().slice(-6)}` : `SBX-${Date.now().toString().slice(-6)}`);
    const desc =
      channel === 'qr_kiosk'
        ? 'Offline-to-Online QR Deposit (APMC Kiosk / Village Agent)'
        : channel === 'qr_upi'
          ? 'Offline-to-Online UPI QR Scan Deposit'
          : 'Sandbox Wallet Top-Up (Simulated UPI/NEFT)';
    db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = datetime('now') WHERE id = ?").run(amount, wallet.id);
    db.prepare(
      'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(wallet.id, req.user!.id, 'deposit', amount, desc, refId);

    const updated = db.prepare('SELECT * FROM wallets WHERE id = ?').get(wallet.id);
    const history = db.prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(req.user!.id);
    res.json({ wallet: updated, walletTransactions: history, reference_id: refId });
  });

  // ── 4. LIVE BIDDING (CORE) ──────────────────────────────────────────────────
  app.post('/api/listings/:id/bids', authMiddleware, requireRole('buyer'), (req: AuthRequest, res) => {
    const listingId = Number(req.params.id);
    const amount = Number(req.body?.amount_per_quintal || 0);

    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId) as
      | {
          id: number;
          farmer_id: number;
          crop_name: string;
          quantity_quintals: number;
          min_price_per_quintal: number;
          current_highest_bid: number;
          highest_bidder_id: number | null;
          status: string;
        }
      | undefined;

    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    if (listing.status !== 'open') {
      res.status(400).json({ error: 'Bidding is closed on this listing.' });
      return;
    }
    if (amount < listing.min_price_per_quintal) {
      res.status(400).json({
        error: `Bid must be at least the minimum reserve price of ₹${listing.min_price_per_quintal}/qtl.`,
      });
      return;
    }
    if (listing.current_highest_bid > 0 && amount <= listing.current_highest_bid) {
      res.status(400).json({
        error: `Bid must exceed current highest bid of ₹${listing.current_highest_bid}/qtl.`,
      });
      return;
    }

    const totalAmount = Math.round(amount * listing.quantity_quintals);
    const wallet = db.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(req.user!.id) as
      | { balance: number }
      | undefined;
    if (!wallet || wallet.balance < totalAmount) {
      res.status(400).json({
        error: `Insufficient wallet balance (₹${wallet?.balance || 0}) for total bid ₹${totalAmount.toLocaleString('en-IN')}. Please add sandbox funds.`,
      });
      return;
    }

    const prevHighestBidderId = listing.highest_bidder_id;

    db.exec('BEGIN IMMEDIATE');
    try {
      // Mark previous active bids as outbid
      db.prepare("UPDATE bids SET status = 'outbid' WHERE listing_id = ? AND status = 'active'").run(listingId);

      const bidRes = db
        .prepare(
          "INSERT INTO bids (listing_id, buyer_id, amount_per_quintal, total_amount, status) VALUES (?, ?, ?, ?, 'active')"
        )
        .run(listingId, req.user!.id, amount, totalAmount);

      db.prepare('UPDATE listings SET current_highest_bid = ?, highest_bidder_id = ? WHERE id = ?').run(
        amount,
        req.user!.id,
        listingId
      );
      db.exec('COMMIT');

      const bidRow = db
        .prepare(
          `SELECT b.*, u.name as buyer_name, bu.business_name
           FROM bids b
           JOIN users u ON b.buyer_id = u.id
           LEFT JOIN buyers bu ON bu.user_id = u.id
           WHERE b.id = ?`
        )
        .get(Number(bidRes.lastInsertRowid));

      const updatedListing = db
        .prepare(
          `SELECT l.*, u.name as farmer_name, hb.name as highest_bidder_name,
                  (SELECT COUNT(*) FROM bids b WHERE b.listing_id = l.id) as bid_count
           FROM listings l
           JOIN users u ON l.farmer_id = u.id
           LEFT JOIN users hb ON l.highest_bidder_id = hb.id
           WHERE l.id = ?`
        )
        .get(listingId);

      // Real-time Socket.IO broadcasts
      io.to(`listing:${listingId}`).emit('bid:new', { listing: updatedListing, bid: bidRow });
      io.emit('listing:updated', updatedListing);

      // Push notifications
      createNotification(
        io,
        listing.farmer_id,
        `New Live Bid on ${listing.crop_name}`,
        `${req.user!.name} bid ₹${amount}/qtl (Total ₹${totalAmount.toLocaleString('en-IN')}).`
      );
      if (prevHighestBidderId && prevHighestBidderId !== req.user!.id) {
        createNotification(
          io,
          prevHighestBidderId,
          `Outbid on ${listing.crop_name}`,
          `A higher bid of ₹${amount}/qtl was placed on listing #${listingId}.`
        );
      }

      res.status(201).json({ bid: bidRow, listing: updatedListing });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  // Farmer accepts a bid -> atomic settlement, wallet debit, transaction record, reward points, notifications
  app.post('/api/listings/:id/accept-bid', authMiddleware, requireRole('farmer', 'admin'), (req: AuthRequest, res) => {
    const listingId = Number(req.params.id);
    const requestedBidId = req.body?.bid_id ? Number(req.body.bid_id) : null;

    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId) as
      | {
          id: number;
          farmer_id: number;
          crop_name: string;
          quantity_quintals: number;
          status: string;
        }
      | undefined;

    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    if (listing.farmer_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Only the listing farmer can accept a bid.' });
      return;
    }
    if (listing.status !== 'open') {
      res.status(400).json({ error: 'Listing is already closed.' });
      return;
    }

    const targetBid = (requestedBidId
      ? db.prepare("SELECT * FROM bids WHERE id = ? AND listing_id = ? AND status IN ('active','outbid')").get(requestedBidId, listingId)
      : db.prepare("SELECT * FROM bids WHERE listing_id = ? AND status = 'active' ORDER BY amount_per_quintal DESC LIMIT 1").get(listingId)) as
      | { id: number; buyer_id: number; amount_per_quintal: number; total_amount: number }
      | undefined;

    if (!targetBid) {
      res.status(400).json({ error: 'No active bid found to accept.' });
      return;
    }

    const buyerWallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(targetBid.buyer_id) as
      | { id: number; balance: number; low_balance_threshold: number }
      | undefined;
    if (!buyerWallet || buyerWallet.balance < targetBid.total_amount) {
      res.status(400).json({
        error: `Buyer wallet balance is insufficient (₹${buyerWallet?.balance || 0} < ₹${targetBid.total_amount}).`,
      });
      return;
    }

    const farmerWallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(listing.farmer_id) as
      | { id: number }
      | undefined;

    const receiptCode = `AGRI-RCPT-${Math.floor(1000 + Math.random() * 9000)}-${listingId}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      // 1. Close listing
      db.prepare(
        "UPDATE listings SET status = 'sold', current_highest_bid = ?, highest_bidder_id = ? WHERE id = ?"
      ).run(targetBid.amount_per_quintal, targetBid.buyer_id, listingId);

      // 2. Update bids
      db.prepare("UPDATE bids SET status = 'accepted' WHERE id = ?").run(targetBid.id);
      db.prepare("UPDATE bids SET status = 'rejected' WHERE listing_id = ? AND id != ?").run(listingId, targetBid.id);

      // 3. Debit buyer wallet & record ledger
      db.prepare("UPDATE wallets SET balance = balance - ?, updated_at = datetime('now') WHERE id = ?").run(
        targetBid.total_amount,
        buyerWallet.id
      );
      db.prepare(
        'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        buyerWallet.id,
        targetBid.buyer_id,
        'debit',
        targetBid.total_amount,
        `Purchase of ${listing.quantity_quintals} qtl ${listing.crop_name} @ ₹${targetBid.amount_per_quintal}/qtl`,
        receiptCode
      );

      // 4. Credit farmer settlement wallet
      if (farmerWallet) {
        db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = datetime('now') WHERE id = ?").run(
          targetBid.total_amount,
          farmerWallet.id
        );
        db.prepare(
          'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          farmerWallet.id,
          listing.farmer_id,
          'credit',
          targetBid.total_amount,
          `Sale payout for ${listing.quantity_quintals} qtl ${listing.crop_name}`,
          receiptCode
        );
      }

      // 5. Record transaction
      const txRes = db
        .prepare(
          `INSERT INTO transactions (
            listing_id, bid_id, farmer_id, buyer_id, crop_name,
            quantity_quintals, price_per_quintal, total_amount, receipt_code
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          listingId,
          targetBid.id,
          listing.farmer_id,
          targetBid.buyer_id,
          listing.crop_name,
          listing.quantity_quintals,
          targetBid.amount_per_quintal,
          targetBid.total_amount,
          receiptCode
        );

      // 6. Add reward points (+120) to farmer
      const pointsEarned = 120;
      db.prepare('INSERT INTO reward_points (farmer_id, points, reason) VALUES (?, ?, ?)').run(
        listing.farmer_id,
        pointsEarned,
        `Completed sale of ${listing.crop_name} (${receiptCode})`
      );

      db.exec('COMMIT');

      const transaction = db.prepare('SELECT * FROM transactions WHERE id = ?').get(Number(txRes.lastInsertRowid));
      const updatedListing = db
        .prepare(
          `SELECT l.*, u.name as farmer_name, hb.name as highest_bidder_name
           FROM listings l
           JOIN users u ON l.farmer_id = u.id
           LEFT JOIN users hb ON l.highest_bidder_id = hb.id
           WHERE l.id = ?`
        )
        .get(listingId);

      // Push notifications & live Socket.IO event
      io.to(`listing:${listingId}`).emit('bid:accepted', { listing: updatedListing, transaction });
      io.emit('listing:updated', updatedListing);

      createNotification(
        io,
        targetBid.buyer_id,
        `Bid Accepted — ${listing.crop_name}`,
        `Your bid of ₹${targetBid.amount_per_quintal}/qtl won! Receipt ${receiptCode} issued and ₹${targetBid.total_amount.toLocaleString('en-IN')} settled.`
      );
      createNotification(
        io,
        listing.farmer_id,
        `Deal Closed +${pointsEarned} Points`,
        `${listing.crop_name} sold for ₹${targetBid.total_amount.toLocaleString('en-IN')} (${receiptCode}). Earned +${pointsEarned} reward points!`
      );

      res.json({ listing: updatedListing, transaction, points_earned: pointsEarned });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/listings/:id/reject-bid', authMiddleware, requireRole('farmer', 'admin'), (req: AuthRequest, res) => {
    const listingId = Number(req.params.id);
    const bidId = Number(req.body?.bid_id);
    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId) as
      | { id: number; farmer_id: number; crop_name: string }
      | undefined;

    if (!listing || (listing.farmer_id !== req.user!.id && req.user!.role !== 'admin')) {
      res.status(403).json({ error: 'Not authorized to reject bids on this listing.' });
      return;
    }

    const bid = db.prepare('SELECT * FROM bids WHERE id = ? AND listing_id = ?').get(bidId, listingId) as
      | { id: number; buyer_id: number; amount_per_quintal: number }
      | undefined;
    if (!bid) {
      res.status(404).json({ error: 'Bid not found.' });
      return;
    }

    db.prepare("UPDATE bids SET status = 'rejected' WHERE id = ?").run(bidId);

    // Recompute highest remaining active bid
    const nextHighest = db
      .prepare("SELECT buyer_id, amount_per_quintal FROM bids WHERE listing_id = ? AND status = 'active' ORDER BY amount_per_quintal DESC LIMIT 1")
      .get(listingId) as { buyer_id: number; amount_per_quintal: number } | undefined;

    db.prepare('UPDATE listings SET current_highest_bid = ?, highest_bidder_id = ? WHERE id = ?').run(
      nextHighest ? nextHighest.amount_per_quintal : 0,
      nextHighest ? nextHighest.buyer_id : null,
      listingId
    );

    const updatedListing = db
      .prepare(
        `SELECT l.*, u.name as farmer_name, hb.name as highest_bidder_name
         FROM listings l
         JOIN users u ON l.farmer_id = u.id
         LEFT JOIN users hb ON l.highest_bidder_id = hb.id
         WHERE l.id = ?`
      )
      .get(listingId);

    io.to(`listing:${listingId}`).emit('bid:rejected', { listing: updatedListing, rejected_bid_id: bidId });
    io.emit('listing:updated', updatedListing);
    createNotification(
      io,
      bid.buyer_id,
      `Bid Declined on ${listing.crop_name}`,
      `Farmer declined the ₹${bid.amount_per_quintal}/qtl offer. You may place a higher bid.`
    );
    res.json({ listing: updatedListing });
  });

  // ── 5. REWARDS & EQUIPMENT MARKETPLACE ──────────────────────────────────────
  app.get('/api/rewards/products', (_req, res) => {
    const products = db.prepare('SELECT * FROM products ORDER BY id ASC').all();
    res.json({ products });
  });

  app.get('/api/rewards/summary', authMiddleware, (req: AuthRequest, res) => {
    const points = getFarmerPointsBalance(req.user!.id);
    const history = db
      .prepare('SELECT * FROM reward_points WHERE farmer_id = ? ORDER BY id DESC LIMIT 20')
      .all(req.user!.id);
    const orders = db
      .prepare('SELECT * FROM orders WHERE farmer_id = ? ORDER BY id DESC LIMIT 20')
      .all(req.user!.id);
    res.json({ points, history, orders });
  });

  app.post('/api/rewards/redeem', authMiddleware, requireRole('farmer', 'admin'), (req: AuthRequest, res) => {
    const productId = Number(req.body?.product_id);
    const quantity = Math.max(1, Number(req.body?.quantity || 1));

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as
      | { id: number; name: string; points_cost: number; stock: number }
      | undefined;
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    if (product.stock < quantity) {
      res.status(400).json({ error: 'Insufficient stock for this item.' });
      return;
    }

    const totalCost = product.points_cost * quantity;
    const balance = getFarmerPointsBalance(req.user!.id);
    if (balance < totalCost) {
      res.status(400).json({ error: `Need ${totalCost} points (you have ${balance} pts).` });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(quantity, productId);
      const orderRes = db
        .prepare(
          'INSERT INTO orders (farmer_id, product_id, product_name, quantity, points_spent, status) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(req.user!.id, productId, product.name, quantity, totalCost, 'confirmed');
      db.exec('COMMIT');

      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(orderRes.lastInsertRowid));
      createNotification(
        io,
        req.user!.id,
        'Reward Order Confirmed',
        `Redeemed ${quantity}x ${product.name} for ${totalCost} points.`
      );
      res.status(201).json({ order, remaining_points: getFarmerPointsBalance(req.user!.id) });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  // ── 6. MARKET DASHBOARD & ML TRENDS ─────────────────────────────────────────
  app.get('/api/markets/crops', (_req, res) => {
    const rows = db.prepare('SELECT DISTINCT crop_name FROM price_history ORDER BY crop_name ASC').all() as Array<{
      crop_name: string;
    }>;
    res.json({ crops: rows.map((r) => r.crop_name) });
  });

  app.get('/api/markets/analysis', (req, res) => {
    const crop = String(req.query.crop || 'Tomato');
    const analysis = getMarketAnalysis(crop);
    if (!analysis) {
      res.status(404).json({ error: `No price history available for ${crop}` });
      return;
    }
    res.json(analysis);
  });

  // ── 7. GEMINI AI AGENT, MAPS GROUNDING, TRANSCRIPTION & TRANSLATOR ──────────
  app.post('/api/ai/chat', authMiddleware, async (req: AuthRequest, res) => {
    const message = String(req.body?.message || '').trim();
    const languageCode = String(req.body?.language_code || req.user!.language || 'en');
    const languageName = String(req.body?.language_name || 'English');
    const mode = req.body?.mode === 'maps' ? 'maps' : 'advisor';
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const lat = typeof req.body?.lat === 'number' ? req.body.lat : undefined;
    const lng = typeof req.body?.lng === 'number' ? req.body.lng : undefined;
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    try {
      const result = await runAgriAdvisorChat({
        message,
        history,
        mode,
        lat,
        lng,
        languageCode,
        languageName,
        userId: req.user!.id,
        userRole: req.user!.role,
        userName: req.user!.name,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini AI service error';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/transcribe', authMiddleware, async (req: AuthRequest, res) => {
    const audioBase64 = String(req.body?.audio_base64 || '').trim();
    const mimeType = String(req.body?.mime_type || 'audio/webm').trim();
    const languageName = String(req.body?.language_name || 'English').trim();
    if (!audioBase64) {
      res.status(400).json({ error: 'Audio recording data is required.' });
      return;
    }
    try {
      const transcript = await transcribeAudioWithGemini({
        audioBase64,
        mimeType,
        languageName,
      });
      res.json({ transcript });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio transcription error';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/translate', async (req, res) => {
    const { language_code, language_name, dictionary } = req.body || {};
    if (!language_name || !dictionary || typeof dictionary !== 'object') {
      res.status(400).json({ error: 'language_name and dictionary object are required.' });
      return;
    }
    try {
      const translated = await translateUiBundle(
        String(language_name),
        String(language_code || 'en'),
        dictionary as Record<string, string>
      );
      res.json({ translations: translated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Translation failed';
      res.status(502).json({ error: msg });
    }
  });

  // ── 8. NOTIFICATIONS ────────────────────────────────────────────────────────
  app.get('/api/notifications', authMiddleware, (req: AuthRequest, res) => {
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 25')
      .all(req.user!.id);
    res.json({ notifications });
  });

  app.post('/api/notifications/read-all', authMiddleware, (req: AuthRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // ── 8B. BANK LOANS & KISAN CREDIT ───────────────────────────────────────────
  const BANK_LOAN_SCHEMES = [
    {
      id: 'sbi-kcc',
      bank_name: 'State Bank of India (SBI Agri)',
      scheme_name: 'Kisan Credit Card (KCC) Crop Loan',
      interest_rate_pct: 4.0,
      min_amount_inr: 5000,
      max_amount_inr: 500000,
      max_tenure_months: 36,
      eligible_roles: ['farmer', 'admin'],
      highlights: 'Subsidized 4% p.a. effective interest for timely repayment · Zero processing fee up to ₹3L',
    },
    {
      id: 'kgb-harvest',
      bank_name: 'Karnataka Gramin Bank',
      scheme_name: 'Harvest & Post-Harvest Warehouse Loan',
      interest_rate_pct: 7.0,
      min_amount_inr: 5000,
      max_amount_inr: 1000000,
      max_tenure_months: 48,
      eligible_roles: ['farmer', 'admin'],
      highlights: 'Pledge stored produce lots to avoid distress selling · Flexible 6–48 month EMI',
    },
    {
      id: 'nabard-infra',
      bank_name: 'NABARD Partner Co-op Bank',
      scheme_name: 'Drip Irrigation & Farm Equipment Loan',
      interest_rate_pct: 6.5,
      min_amount_inr: 10000,
      max_amount_inr: 1500000,
      max_tenure_months: 60,
      eligible_roles: ['farmer', 'buyer', 'admin'],
      highlights: 'For solar pumps, polyhouses, cold storage, and transport crates · Up to 5-year tenure',
    },
    {
      id: 'hdfc-mandi',
      bank_name: 'HDFC Agri Trade Finance',
      scheme_name: 'Mandi Buyer Working Capital Credit',
      interest_rate_pct: 8.5,
      min_amount_inr: 25000,
      max_amount_inr: 2500000,
      max_tenure_months: 24,
      eligible_roles: ['buyer', 'admin'],
      highlights: 'Instant wallet liquidity for wholesale mandi bidding & bulk lot settlements',
    },
  ];

  function computeLoanMath(principal: number, annualRatePct: number, tenureMonths: number) {
    const monthlyRate = annualRatePct / 12 / 100;
    if (monthlyRate <= 0) {
      const emi = Math.round(principal / tenureMonths);
      return { monthlyEmi: emi, totalRepayable: emi * tenureMonths };
    }
    const factor = Math.pow(1 + monthlyRate, tenureMonths);
    const emi = Math.round((principal * monthlyRate * factor) / (factor - 1));
    return {
      monthlyEmi: emi,
      totalRepayable: emi * tenureMonths,
    };
  }

  function getUserInstantSanctionLimit(user: AuthUser): {
    instant_limit_inr: number;
    max_eligible_inr: number;
    basis: string;
  } {
    if (user.role === 'farmer') {
      const profile = db
        .prepare('SELECT farm_size_acres, profile_completed FROM farmers WHERE user_id = ?')
        .get(user.id) as { farm_size_acres: number; profile_completed: number } | undefined;
      const openLotsValue = db
        .prepare(
          "SELECT COALESCE(SUM(quantity_quintals * min_price_per_quintal), 0) as v FROM listings WHERE farmer_id = ? AND status = 'open'"
        )
        .get(user.id) as { v: number };
      const settledValue = db
        .prepare('SELECT COALESCE(SUM(total_amount), 0) as v FROM transactions WHERE farmer_id = ?')
        .get(user.id) as { v: number };
      const pts = getFarmerPointsBalance(user.id);
      const acres = profile?.farm_size_acres || 2;
      const instantLimit = Math.min(
        500000,
        Math.round(50000 + acres * 25000 + openLotsValue.v * 0.4 + settledValue.v * 0.25 + pts * 20)
      );
      return {
        instant_limit_inr: instantLimit,
        max_eligible_inr: Math.max(instantLimit, 1500000),
        basis: `${acres} acres farm profile + ₹${Math.round(openLotsValue.v).toLocaleString('en-IN')} active crop lots + ${pts} reward pts`,
      };
    }

    const settledBuyer = db
      .prepare('SELECT COALESCE(SUM(total_amount), 0) as v FROM transactions WHERE buyer_id = ?')
      .get(user.id) as { v: number };
    const walletRow = db.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(user.id) as
      | { balance: number }
      | undefined;
    const instantLimit = Math.min(
      1000000,
      Math.round(100000 + settledBuyer.v * 0.5 + (walletRow?.balance || 0) * 0.5)
    );
    return {
      instant_limit_inr: instantLimit,
      max_eligible_inr: 2500000,
      basis: `₹${Math.round(settledBuyer.v).toLocaleString('en-IN')} settled trade volume + wallet history`,
    };
  }

  app.get('/api/loans/schemes', (_req, res) => {
    res.json({ schemes: BANK_LOAN_SCHEMES });
  });

  app.get('/api/loans', authMiddleware, (req: AuthRequest, res) => {
    const loans = db
      .prepare('SELECT * FROM bank_loans WHERE user_id = ? ORDER BY id DESC')
      .all(req.user!.id);
    const eligibility = getUserInstantSanctionLimit(req.user!);
    res.json({
      schemes: BANK_LOAN_SCHEMES,
      loans,
      eligibility,
    });
  });

  app.post('/api/loans/apply', authMiddleware, (req: AuthRequest, res) => {
    const schemeId = String(req.body?.scheme_id || '').trim();
    const scheme = BANK_LOAN_SCHEMES.find((s) => s.id === schemeId);
    if (!scheme) {
      res.status(400).json({ error: 'Selected bank loan scheme was not found.' });
      return;
    }
    if (!scheme.eligible_roles.includes(req.user!.role)) {
      res.status(403).json({ error: `${scheme.scheme_name} is available for ${scheme.eligible_roles.join(' / ')} accounts.` });
      return;
    }

    const amount = Number(req.body?.amount_inr);
    const tenure = Math.round(Number(req.body?.tenure_months));
    const purpose = String(req.body?.purpose || '').trim();
    const cropCollateral = String(req.body?.crop_collateral || '').trim().slice(0, 160);
    const creditToWallet = req.body?.credit_to_wallet !== false;

    if (!Number.isFinite(amount) || amount < scheme.min_amount_inr || amount > scheme.max_amount_inr) {
      res.status(400).json({
        error: `Loan amount must be between ₹${scheme.min_amount_inr.toLocaleString('en-IN')} and ₹${scheme.max_amount_inr.toLocaleString('en-IN')}.`,
      });
      return;
    }
    if (!Number.isFinite(tenure) || tenure < 3 || tenure > scheme.max_tenure_months) {
      res.status(400).json({
        error: `Tenure must be between 3 and ${scheme.max_tenure_months} months.`,
      });
      return;
    }
    if (!purpose || purpose.length > 240) {
      res.status(400).json({ error: 'Please provide a brief loan purpose (up to 240 characters).' });
      return;
    }

    const eligibility = getUserInstantSanctionLimit(req.user!);
    const instantApproved = amount <= eligibility.instant_limit_inr;
    const status = instantApproved ? 'disbursed' : 'pending';
    const { monthlyEmi, totalRepayable } = computeLoanMath(amount, scheme.interest_rate_pct, tenure);
    const refCode = `LN-${scheme.id.toUpperCase().replace(/[^A-Z0-9]/g, '')}-${Date.now().toString().slice(-6)}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      const insertRes = db
        .prepare(
          `INSERT INTO bank_loans (
            user_id, bank_name, scheme_name, purpose, crop_collateral,
            amount_inr, tenure_months, interest_rate_pct,
            monthly_emi_inr, total_repayable_inr, amount_repaid_inr,
            reference_code, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        )
        .run(
          req.user!.id,
          scheme.bank_name,
          scheme.scheme_name,
          purpose,
          cropCollateral || req.user!.location,
          amount,
          tenure,
          scheme.interest_rate_pct,
          monthlyEmi,
          totalRepayable,
          refCode,
          status
        );

      let newWalletBalance: number | null = null;
      if (instantApproved && creditToWallet) {
        db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = datetime('now') WHERE user_id = ?").run(
          amount,
          req.user!.id
        );
        const wallet = db.prepare('SELECT id, balance FROM wallets WHERE user_id = ?').get(req.user!.id) as
          | { id: number; balance: number }
          | undefined;
        if (wallet) {
          db.prepare(
            'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(
            wallet.id,
            req.user!.id,
            'credit',
            amount,
            `Bank Loan Disbursed: ${scheme.bank_name} (${scheme.scheme_name})`,
            refCode
          );
          newWalletBalance = wallet.balance;
        }
      }

      db.exec('COMMIT');

      const loan = db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(Number(insertRes.lastInsertRowid));
      createNotification(
        io,
        req.user!.id,
        instantApproved ? 'Bank Loan Disbursed' : 'Loan Application Submitted',
        instantApproved
          ? `₹${amount.toLocaleString('en-IN')} from ${scheme.bank_name} (${refCode}) has been sanctioned${creditToWallet ? ' and credited to your wallet' : ''}.`
          : `Application ${refCode} for ₹${amount.toLocaleString('en-IN')} with ${scheme.bank_name} is pending bank/APMC review.`
      );

      res.status(201).json({
        loan,
        wallet_balance: newWalletBalance,
        instant_sanctioned: instantApproved,
        message: instantApproved
          ? `Loan sanctioned & disbursed! ₹${amount.toLocaleString('en-IN')} credited (${refCode}).`
          : `Application submitted (${refCode}). Queued for Bank / APMC Admin sanction review.`,
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/loans/:id/repay', authMiddleware, (req: AuthRequest, res) => {
    const loanId = Number(req.params.id);
    const requestedAmount = Number(req.body?.amount_inr);

    const loan = db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(loanId) as
      | {
          id: number;
          user_id: number;
          bank_name: string;
          scheme_name: string;
          monthly_emi_inr: number;
          total_repayable_inr: number;
          amount_repaid_inr: number;
          reference_code: string;
          status: string;
        }
      | undefined;

    if (!loan) {
      res.status(404).json({ error: 'Loan record not found.' });
      return;
    }
    if (loan.user_id !== req.user!.id) {
      res.status(403).json({ error: 'You can only repay your own loan.' });
      return;
    }
    if (loan.status !== 'disbursed') {
      res.status(400).json({ error: `Cannot repay a loan in '${loan.status}' status.` });
      return;
    }

    const remaining = Math.max(0, Math.round(loan.total_repayable_inr - loan.amount_repaid_inr));
    if (remaining <= 0) {
      res.status(400).json({ error: 'This loan is already fully repaid.' });
      return;
    }

    const payAmount = Number.isFinite(requestedAmount) && requestedAmount > 0
      ? Math.min(remaining, Math.round(requestedAmount))
      : Math.min(remaining, Math.round(loan.monthly_emi_inr));

    const wallet = db.prepare('SELECT id, balance FROM wallets WHERE user_id = ?').get(req.user!.id) as
      | { id: number; balance: number }
      | undefined;
    if (!wallet || wallet.balance < payAmount) {
      res.status(400).json({
        error: `Insufficient wallet balance (₹${(wallet?.balance || 0).toLocaleString('en-IN')}) for EMI payment of ₹${payAmount.toLocaleString('en-IN')}. Add funds first.`,
      });
      return;
    }

    const nextRepaid = loan.amount_repaid_inr + payAmount;
    const nextStatus = nextRepaid >= loan.total_repayable_inr ? 'repaid' : 'disbursed';
    const repayRef = `EMI-${loan.reference_code}-${Date.now().toString().slice(-4)}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE wallets SET balance = balance - ?, updated_at = datetime('now') WHERE user_id = ?").run(
        payAmount,
        req.user!.id
      );
      db.prepare(
        'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        wallet.id,
        req.user!.id,
        'debit',
        payAmount,
        `Loan EMI Repayment: ${loan.bank_name} (${loan.reference_code})`,
        repayRef
      );
      db.prepare('UPDATE bank_loans SET amount_repaid_inr = ?, status = ? WHERE id = ?').run(
        nextRepaid,
        nextStatus,
        loan.id
      );
      db.exec('COMMIT');

      const updatedLoan = db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(loan.id);
      const updatedWallet = db.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(req.user!.id) as {
        balance: number;
      };
      createNotification(
        io,
        req.user!.id,
        nextStatus === 'repaid' ? 'Loan Fully Repaid' : 'EMI Payment Confirmed',
        nextStatus === 'repaid'
          ? `Final payment of ₹${payAmount.toLocaleString('en-IN')} cleared ${loan.bank_name} loan ${loan.reference_code}.`
          : `Paid ₹${payAmount.toLocaleString('en-IN')} toward ${loan.reference_code}. Remaining balance: ₹${Math.max(0, loan.total_repayable_inr - nextRepaid).toLocaleString('en-IN')}.`
      );
      res.json({ loan: updatedLoan, wallet_balance: updatedWallet.balance });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/admin/loans/:id/decision', authMiddleware, requireRole('admin'), (req: AuthRequest, res) => {
    const loanId = Number(req.params.id);
    const decision = req.body?.decision === 'reject' ? 'reject' : 'disburse';
    const loan = db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(loanId) as
      | {
          id: number;
          user_id: number;
          bank_name: string;
          scheme_name: string;
          amount_inr: number;
          reference_code: string;
          status: string;
        }
      | undefined;

    if (!loan) {
      res.status(404).json({ error: 'Loan not found.' });
      return;
    }
    if (loan.status !== 'pending') {
      res.status(400).json({ error: 'Only pending loan applications can be reviewed.' });
      return;
    }

    if (decision === 'reject') {
      db.prepare("UPDATE bank_loans SET status = 'rejected' WHERE id = ?").run(loan.id);
      createNotification(
        io,
        loan.user_id,
        'Loan Application Update',
        `Your loan application ${loan.reference_code} (₹${loan.amount_inr.toLocaleString('en-IN')}) was not approved.`
      );
      res.json({ loan: db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(loan.id) });
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE bank_loans SET status = 'disbursed' WHERE id = ?").run(loan.id);
      db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = datetime('now') WHERE user_id = ?").run(
        loan.amount_inr,
        loan.user_id
      );
      const wallet = db.prepare('SELECT id FROM wallets WHERE user_id = ?').get(loan.user_id) as
        | { id: number }
        | undefined;
      if (wallet) {
        db.prepare(
          'INSERT INTO wallet_transactions (wallet_id, user_id, type, amount, description, reference_id) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          wallet.id,
          loan.user_id,
          'credit',
          loan.amount_inr,
          `Bank Loan Disbursed (Admin Sanctioned): ${loan.bank_name}`,
          loan.reference_code
        );
      }
      db.exec('COMMIT');

      createNotification(
        io,
        loan.user_id,
        'Bank Loan Sanctioned & Disbursed',
        `Your ${loan.bank_name} loan (${loan.reference_code}) for ₹${loan.amount_inr.toLocaleString('en-IN')} has been disbursed to your wallet.`
      );
      res.json({ loan: db.prepare('SELECT * FROM bank_loans WHERE id = ?').get(loan.id) });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  // ── 9. ADMIN DASHBOARD ──────────────────────────────────────────────────────
  app.get('/api/admin/overview', authMiddleware, requireRole('admin'), (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.*, w.balance as wallet_balance
         FROM users u LEFT JOIN wallets w ON w.user_id = u.id
         ORDER BY u.id DESC`
      )
      .all();
    const listings = db
      .prepare(
        `SELECT l.*, u.name as farmer_name, hb.name as highest_bidder_name
         FROM listings l
         JOIN users u ON l.farmer_id = u.id
         LEFT JOIN users hb ON l.highest_bidder_id = hb.id
         ORDER BY l.id DESC`
      )
      .all();
    const bids = db
      .prepare(
        `SELECT b.*, u.name as buyer_name, l.crop_name
         FROM bids b
         JOIN users u ON b.buyer_id = u.id
         JOIN listings l ON b.listing_id = l.id
         ORDER BY b.id DESC LIMIT 50`
      )
      .all();
    const transactions = db
      .prepare(
        `SELECT t.*, f.name as farmer_name, b.name as buyer_name
         FROM transactions t
         JOIN users f ON t.farmer_id = f.id
         JOIN users b ON t.buyer_id = b.id
         ORDER BY t.id DESC`
      )
      .all();
    const loans = db
      .prepare(
        `SELECT bl.*, u.name as applicant_name, u.role as applicant_role
         FROM bank_loans bl
         JOIN users u ON bl.user_id = u.id
         ORDER BY bl.id DESC`
      )
      .all();
    const gmvRow = db.prepare('SELECT COALESCE(SUM(total_amount), 0) as total FROM transactions').get() as {
      total: number;
    };

    res.json({
      stats: {
        total_users: users.length,
        total_listings: listings.length,
        open_listings: (listings as Array<{ status: string }>).filter((l) => l.status === 'open').length,
        total_bids: bids.length,
        total_transactions: transactions.length,
        total_gmv_inr: gmvRow.total,
      },
      users,
      listings,
      bids,
      transactions,
      loans,
    });
  });

  // Mount Vite dev middleware or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AgriConnect AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
