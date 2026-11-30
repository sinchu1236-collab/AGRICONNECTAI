export type UserRole = 'farmer' | 'buyer' | 'admin';

export interface User {
  id: number;
  name: string;
  phone: string;
  role: UserRole;
  language: string;
  location: string;
  business_name?: string;
  wallet_balance?: number;
}

export interface Listing {
  id: number;
  farmer_id: number;
  farmer_name: string;
  farmer_phone?: string;
  crop_name: string;
  variety: string;
  quantity_quintals: number;
  quality_grade: string;
  harvest_date: string;
  location: string;
  image_url: string;
  min_price_per_quintal: number;
  current_highest_bid: number;
  highest_bidder_id: number | null;
  highest_bidder_name?: string | null;
  status: 'open' | 'sold' | 'cancelled';
  bid_count?: number;
  active_bids_count?: number;
  created_at: string;
}

export interface Bid {
  id: number;
  listing_id: number;
  buyer_id: number;
  buyer_name?: string;
  business_name?: string;
  amount_per_quintal: number;
  total_amount: number;
  status: 'active' | 'accepted' | 'rejected' | 'outbid';
  created_at: string;
  crop_name?: string;
  quantity_quintals?: number;
  location?: string;
  listing_status?: string;
  current_highest_bid?: number;
}

export interface Wallet {
  id: number;
  user_id: number;
  balance: number;
  low_balance_threshold: number;
  updated_at: string;
}

export interface WalletTransaction {
  id: number;
  wallet_id: number;
  user_id: number;
  type: 'deposit' | 'debit' | 'credit';
  amount: number;
  description: string;
  reference_id: string;
  status?: 'completed' | 'pending' | 'failed';
  created_at: string;
}

export interface DealTransaction {
  id: number;
  listing_id: number;
  bid_id: number;
  farmer_id: number;
  buyer_id: number;
  farmer_name?: string;
  buyer_name?: string;
  business_name?: string;
  crop_name: string;
  quantity_quintals: number;
  price_per_quintal: number;
  total_amount: number;
  receipt_code: string;
  created_at: string;
}

export interface RewardProduct {
  id: number;
  name: string;
  category: 'tools' | 'seeds' | 'fertilizers' | 'company_offer';
  partner_company: string;
  description: string;
  points_cost: number;
  mrp_inr: number;
  discount_percent: number;
  stock: number;
}

export interface RewardOrder {
  id: number;
  farmer_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  points_spent: number;
  status: string;
  created_at: string;
}

export interface MarketComparison {
  market_name: string;
  current_modal_price: number;
  min_price: number;
  max_price: number;
  arrivals_tonnes: number;
  day_change_pct: number;
  predicted_7d_price: number;
  trend_pct: number;
  direction: 'rising' | 'softening';
  history: Array<{
    date: string;
    modal_price: number;
    min_price: number;
    max_price: number;
  }>;
  forecast: Array<{
    date: string;
    predicted_price: number;
  }>;
}

export interface MarketAnalysis {
  crop_name: string;
  average_current_price: number;
  recommended_market: MarketComparison;
  markets: MarketComparison[];
}

export interface AppNotification {
  id: number;
  user_id: number;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface BankLoanScheme {
  id: string;
  bank_name: string;
  scheme_name: string;
  interest_rate_pct: number;
  min_amount_inr: number;
  max_amount_inr: number;
  max_tenure_months: number;
  eligible_roles: Array<'farmer' | 'buyer' | 'admin'>;
  highlights: string;
}

export interface BankLoan {
  id: number;
  user_id: number;
  applicant_name?: string;
  applicant_role?: UserRole;
  bank_name: string;
  scheme_name: string;
  purpose: string;
  crop_collateral: string;
  amount_inr: number;
  tenure_months: number;
  interest_rate_pct: number;
  monthly_emi_inr: number;
  total_repayable_inr: number;
  amount_repaid_inr: number;
  reference_code: string;
  status: 'pending' | 'approved' | 'disbursed' | 'repaid' | 'rejected';
  created_at: string;
}

export interface FarmerProfile {
  id: number;
  user_id: number;
  farm_size_acres: number;
  primary_crops: string;
  upi_id: string;
  profile_completed: number;
}

export interface BuyerProfile {
  id: number;
  user_id: number;
  business_name: string;
  gst_number: string;
  preferred_crops: string;
}

export interface QrProfile {
  user_id: number;
  upi_id: string;
  qr_code_payload: string;
  qr_label: string;
  qr_image_data: string;
  qr_linked: number;
  updated_at?: string;
}
