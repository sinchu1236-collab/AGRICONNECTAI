import { createHash } from 'node:crypto';
import { FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type, type Content } from '@google/genai';
import { db, getMarketAnalysis } from './db.ts';

/**
 * Server-side Gemini AI Advisor for AgriConnect AI.
 * Supports:
 *  - Multi-turn chat with custom tool calling (get_prices, recommend_market, best_bid, explain_points)
 *  - Google Maps Grounding via gemini-4-hydrogen (googleMaps tool)
 *  - Audio transcription via gemini-3.5-transcribe
 *  - Dynamic translation for all 22 Scheduled Indian Languages
 */

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const toolDeclarations: FunctionDeclaration[] = [
  {
    name: 'get_prices',
    description:
      'Get current and historical Agmarknet mandi modal prices per quintal for a crop (e.g., Tomato, Onion, Paddy, Turmeric, Ragi).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        crop_name: {
          type: Type.STRING,
          description: 'Crop name such as Tomato, Onion, Paddy, Turmeric, or Ragi.',
        },
      },
      required: ['crop_name'],
    },
  },
  {
    name: 'recommend_market',
    description:
      'Run the ML price trend comparison across mandis and recommend the best market to sell a crop for highest predicted 7-day return.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        crop_name: {
          type: Type.STRING,
          description: 'Crop name to analyze across markets.',
        },
      },
      required: ['crop_name'],
    },
  },
  {
    name: 'best_bid',
    description:
      'Inspect open crop listings and active live bids to identify the best current offer compared to minimum reserve price and mandi modal price.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        crop_name: {
          type: Type.STRING,
          description: 'Optional crop filter (leave empty to inspect all open listings).',
        },
      },
    },
  },
  {
    name: 'explain_points',
    description:
      'Check a farmer reward points balance, recent point earnings, and affordable agricultural equipment or partner discounts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        user_id: {
          type: Type.INTEGER,
          description: 'Optional user ID of the farmer.',
        },
      },
    },
  },
];

function executeTool(name: string, args: Record<string, unknown>, currentUserId: number): unknown {
  if (name === 'get_prices') {
    const crop = String(args.crop_name || 'Tomato');
    const analysis = getMarketAnalysis(crop);
    if (!analysis) {
      return { error: `No mandi price history found for "${crop}". Available: Tomato, Onion, Paddy, Turmeric, Ragi.` };
    }
    return {
      crop,
      average_current_price_inr_per_quintal: analysis.average_current_price,
      markets: analysis.markets.map((m) => ({
        market: m.market_name,
        modal_price: m.current_modal_price,
        min_price: m.min_price,
        max_price: m.max_price,
        day_change_pct: m.day_change_pct,
      })),
    };
  }

  if (name === 'recommend_market') {
    const crop = String(args.crop_name || 'Tomato');
    const analysis = getMarketAnalysis(crop);
    if (!analysis) {
      return { error: `No market data found for "${crop}".` };
    }
    return {
      crop,
      recommended_market: analysis.recommended_market.market_name,
      current_modal_price: analysis.recommended_market.current_modal_price,
      predicted_7d_price: analysis.recommended_market.predicted_7d_price,
      trend_pct: analysis.recommended_market.trend_pct,
      direction: analysis.recommended_market.direction,
      comparison: analysis.markets.map((m) => ({
        market: m.market_name,
        current: m.current_modal_price,
        predicted_7d: m.predicted_7d_price,
      })),
    };
  }

  if (name === 'best_bid') {
    const cropFilter = args.crop_name ? String(args.crop_name).trim() : '';
    const listings = (cropFilter
      ? db
          .prepare(
            `SELECT l.*, u.name as farmer_name, hb.name as highest_bidder_name
             FROM listings l
             JOIN users u ON l.farmer_id = u.id
             LEFT JOIN users hb ON l.highest_bidder_id = hb.id
             WHERE l.status = 'open' AND LOWER(l.crop_name) LIKE LOWER(?)
             ORDER BY l.current_highest_bid DESC`
          )
          .all(`%${cropFilter}%`)
      : db
          .prepare(
            `SELECT l.*, u.name as farmer_name, hb.name as highest_bidder_name
             FROM listings l
             JOIN users u ON l.farmer_id = u.id
             LEFT JOIN users hb ON l.highest_bidder_id = hb.id
             WHERE l.status = 'open'
             ORDER BY l.current_highest_bid DESC`
          )
          .all()) as Array<Record<string, unknown>>;

    return {
      open_listings_count: listings.length,
      listings: listings.map((l) => ({
        id: l.id,
        crop: l.crop_name,
        quantity_quintals: l.quantity_quintals,
        min_price: l.min_price_per_quintal,
        current_highest_bid: l.current_highest_bid,
        highest_bidder: l.highest_bidder_name || 'No bids yet',
        total_offer_inr: Number(l.current_highest_bid || 0) * Number(l.quantity_quintals || 0),
        location: l.location,
      })),
    };
  }

  if (name === 'explain_points') {
    const targetId = Number(args.user_id || currentUserId || 1);
    const totalRow = db
      .prepare('SELECT COALESCE(SUM(points), 0) as total FROM reward_points WHERE farmer_id = ?')
      .get(targetId) as { total: number };
    const spentRow = db
      .prepare('SELECT COALESCE(SUM(points_spent), 0) as spent FROM orders WHERE farmer_id = ?')
      .get(targetId) as { spent: number };
    const available = totalRow.total - spentRow.spent;

    const history = db
      .prepare('SELECT points, reason, created_at FROM reward_points WHERE farmer_id = ? ORDER BY id DESC LIMIT 5')
      .all(targetId);

    const affordable = db
      .prepare(
        'SELECT name, category, partner_company, points_cost, discount_percent FROM products WHERE points_cost <= ? ORDER BY points_cost DESC LIMIT 4'
      )
      .all(Math.max(available, 150));

    return {
      farmer_id: targetId,
      available_points: available,
      total_earned: totalRow.total,
      total_redeemed: spentRow.spent,
      recent_earnings: history,
      redeemable_items: affordable,
    };
  }

  return { error: `Unknown tool: ${name}` };
}

export interface ChatTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface MapsGroundingLink {
  title: string;
  uri: string;
  snippets: string[];
}

export async function runAgriAdvisorChat(params: {
  message: string;
  history?: ChatTurnInput[];
  mode?: 'advisor' | 'maps';
  lat?: number;
  lng?: number;
  languageName: string;
  languageCode: string;
  userId: number;
  userRole: string;
  userName: string;
}) {
  const ai = getClient();
  const historyContents: Content[] = (params.history || [])
    .slice(-10)
    .filter((m) => m.text && m.text.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text }],
    }));

  // Mode 1: Google Maps Grounding via gemini-4-hydrogen + googleMaps tool
  if (params.mode === 'maps') {
    const mapsSystemInstruction = `You are AgriConnect AI Local Mandi & Agri-Kiosk Locator helping ${params.userName} (${params.userRole}).
Always reply in ${params.languageName} (code: ${params.languageCode}).
Use Google Maps data to provide accurate, up-to-date local agricultural markets (APMCs), cold storages, soil testing labs, fertilizer depots, or offline cash-in banking kiosks near the user's requested location.`;

    const toolConfig =
      typeof params.lat === 'number' && typeof params.lng === 'number'
        ? {
            retrievalConfig: {
              latLng: {
                latitude: params.lat,
                longitude: params.lng,
              },
            },
          }
        : undefined;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [...historyContents, { role: 'user', parts: [{ text: params.message }] }],
      config: {
        systemInstruction: mapsSystemInstruction,
        tools: [{ googleMaps: {} }],
        ...(toolConfig ? { toolConfig } : {}),
      },
    });

    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const mapSources: MapsGroundingLink[] = [];
    for (const chunk of rawChunks as Array<{
      maps?: {
        uri?: string;
        title?: string;
        placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
      };
    }>) {
      if (chunk.maps?.uri) {
        const snippets = (chunk.maps.placeAnswerSources?.reviewSnippets || [])
          .map((s) => s.content || '')
          .filter(Boolean);
        mapSources.push({
          title: chunk.maps.title || 'View on Google Maps',
          uri: chunk.maps.uri,
          snippets,
        });
      }
    }

    return {
      reply: response.text || 'No location details found.',
      tools_used: ['googleMaps'],
      map_sources: mapSources,
    };
  }

  // Mode 2: Multi-turn Mandi & Bidding Assistant with custom database tools
  const systemInstruction = `You are AgriConnect AI Advisor, a helpful, concise agricultural mandi expert helping Indian farmers and buyers.
User: ${params.userName} (role: ${params.userRole}, id: ${params.userId}).
CRITICAL: Always reply in ${params.languageName} (language code: ${params.languageCode}). Use natural, clear language suitable for voice read-aloud as well as text chat.
When asked about crop prices, best markets, active bids, or reward points, call the appropriate tools (get_prices, recommend_market, best_bid, explain_points) before answering so your numbers are grounded in live database data. Keep answers concise (3-5 short sentences or clean bullet points) with INR (₹) per quintal.`;

  const contents: Content[] = [...historyContents, { role: 'user', parts: [{ text: params.message }] }];
  const toolsUsed: string[] = [];

  let response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction,
      tools: [{ functionDeclarations: toolDeclarations }],
    },
  });

  // Handle up to 3 rounds of function calls
  for (let step = 0; step < 3; step++) {
    const calls = response.functionCalls;
    if (!calls || calls.length === 0) break;

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const responseParts = calls.map((call) => {
      toolsUsed.push(call.name || 'unknown');
      const result = executeTool(call.name || '', (call.args as Record<string, unknown>) || {}, params.userId);
      return {
        functionResponse: {
          id: call.id,
          name: call.name,
          response: { result },
        },
      };
    });

    contents.push({
      role: 'user',
      parts: responseParts,
    });

    response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: toolDeclarations }],
      },
    });
  }

  return {
    reply: response.text || 'Unable to generate a response right now.',
    tools_used: [...new Set(toolsUsed)],
    map_sources: [] as MapsGroundingLink[],
  };
}

export async function transcribeAudioWithGemini(params: {
  audioBase64: string;
  mimeType: string;
  languageName: string;
}): Promise<string> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType || 'audio/webm',
            data: params.audioBase64,
          },
        },
        {
          text: `Transcribe this spoken agricultural marketplace query accurately. Language hint: ${params.languageName}. Return only the transcribed text without quotes or commentary.`,
        },
      ],
    },
  });
  return (response.text || '').trim();
}

function extractJsonObject(raw: string): Record<string, string> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Translation response was not a JSON object.');
  }
  return parsed as Record<string, string>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function translateUiBundle(
  targetLanguageName: string,
  targetLanguageCode: string,
  baseDictionary: Record<string, string>
): Promise<Record<string, string>> {
  const cleanCode = String(targetLanguageCode || 'en').trim().toLowerCase();
  if (cleanCode === 'en') {
    return { ...baseDictionary };
  }

  const dictHash = createHash('sha256')
    .update(JSON.stringify(baseDictionary))
    .digest('hex')
    .slice(0, 16);
  const cacheKey = `${cleanCode}:${dictHash}`;

  const cached = db
    .prepare('SELECT translations_json FROM translation_cache WHERE cache_key = ?')
    .get(cacheKey) as { translations_json: string } | undefined;

  if (cached?.translations_json) {
    try {
      const parsed = JSON.parse(cached.translations_json) as Record<string, string>;
      return { ...baseDictionary, ...parsed };
    } catch {
      // fall through and regenerate if cached JSON was corrupted
    }
  }

  const ai = getClient();
  const prompt = `Translate all JSON string values from English into ${targetLanguageName} (ISO/BCP-47 code: ${cleanCode}) using natural native script suitable for an agricultural commodity marketplace in India. Keep every JSON key identical and keep placeholders like {count} or AI/QR/UPI intact. Return ONLY a valid JSON object.\n\n${JSON.stringify(
    baseDictionary
  )}`;

  const attempts: Array<{ model: string; config?: Record<string, unknown> }> = [
    {
      model: 'gemini-4-hydrogen',
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    },
    {
      model: 'gemini-3.1-flash-lite',
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    },
    {
      model: 'gemini-4-hydrogen',
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    },
    {
      model: 'gemini-3.1-flash-lite',
      config: {
        responseMimeType: 'application/json',
      },
    },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: prompt,
        config: attempt.config,
      });
      const parsed = extractJsonObject(response.text || '{}');
      const merged: Record<string, string> = {};
      for (const [k, fallbackVal] of Object.entries(baseDictionary)) {
        const val = parsed[k];
        merged[k] = typeof val === 'string' && val.trim() ? val.trim() : fallbackVal;
      }

      db.prepare(
        'INSERT OR REPLACE INTO translation_cache (cache_key, language_code, translations_json) VALUES (?, ?, ?)'
      ).run(cacheKey, cleanCode, JSON.stringify(merged));

      return merged;
    } catch (err) {
      lastError = err;
      if (i < attempts.length - 1) {
        await sleep(350 * (i + 1));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Translation service temporarily unavailable.');
}
