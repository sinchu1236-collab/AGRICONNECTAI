import React, { useEffect, useRef, useState } from 'react';
import {
  Compass,
  ExternalLink,
  MapPin,
  Mic,
  RotateCcw,
  Send,
  Square,
  Volume2,
  Wrench,
} from 'lucide-react';
import type { LanguageConfig, TranslationDict } from '../i18n/languages';
import type { User } from '../types';

interface AiAdvisorPanelProps {
  user: User | null;
  token: string | null;
  language: LanguageConfig;
  t: TranslationDict;
  onOpenAuth: () => void;
}

interface MapSource {
  title: string;
  uri: string;
  snippets: string[];
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  tools?: string[];
  map_sources?: MapSource[];
}

function getWelcomeMessage(user: User | null, language: LanguageConfig): ChatMessage {
  return {
    role: 'assistant',
    text: `Namaste${user ? ` ${user.name}` : ''}! I am your AgriConnect AI Advisor (${language.nativeName}). Switch between Mandi & Bid Tools (prices, ML forecasts, bids, points) and Google Maps Grounding (nearby APMC markets, cold storages, cash-in kiosks), or hold a multi-turn conversation by text or voice.`,
  };
}

export const AiAdvisorPanel: React.FC<AiAdvisorPanelProps> = ({
  user,
  token,
  language,
  t,
  onOpenAuth,
}) => {
  const [mode, setMode] = useState<'advisor' | 'maps'>('advisor');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    getWelcomeMessage(user, language),
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  // Audio recording + Gemini 3.5 Transcribe state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  // Optional browser geolocation for Maps Grounding
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string>('');

  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language.speechLang;
    utterance.rate = 0.96;
    window.speechSynthesis.speak(utterance);
  };

  const requestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('Geolocation unavailable in this browser.');
      return;
    }
    setGeoStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoStatus(
          `Pinned (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`
        );
      },
      () => {
        setGeoStatus('Location permission denied; using query place names.');
      },
      { timeout: 6000 }
    );
  };

  const sendMessage = async (textToSend: string, overrideMode?: 'advisor' | 'maps') => {
    const trimmed = textToSend.trim();
    if (!trimmed) return;
    if (!token) {
      onOpenAuth();
      return;
    }

    const activeMode = overrideMode || mode;
    const priorHistory = messages.map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: trimmed,
          history: priorHistory,
          mode: activeMode,
          lat: activeMode === 'maps' && coords ? coords.lat : undefined,
          lng: activeMode === 'maps' && coords ? coords.lng : undefined,
          language_code: language.code,
          language_name: language.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini AI advisor request failed');
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: data.reply,
          tools: data.tools_used || [],
          map_sources: data.map_sources || [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `Error: ${err instanceof Error ? err.message : 'Unable to reach Gemini AI service.'}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const handleToggleVoiceRecording = async () => {
    setVoiceError('');
    if (!token) {
      onOpenAuth();
      return;
    }

    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setVoiceError('Audio recording is not supported in this browser. Please type your query.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        stopTracks();

        if (audioBlob.size < 100) {
          setVoiceError('Recording was too short. Please speak for 1–2 seconds.');
          return;
        }

        setTranscribing(true);
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            if (!base64Data) {
              throw new Error('Could not encode audio recording.');
            }

            const res = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                audio_base64: base64Data,
                mime_type: mimeType,
                language_name: language.name,
              }),
            });
            const data = await res.json();
            if (!res.ok) {
              throw new Error(data.error || 'Transcription failed');
            }
            const transcript = String(data.transcript || '').trim();
            if (transcript) {
              setInput(transcript);
              await sendMessage(transcript);
            } else {
              setVoiceError('No speech detected in the recording.');
            }
          } catch (err) {
            setVoiceError(
              err instanceof Error ? err.message : 'Unable to transcribe audio with Gemini.'
            );
          } finally {
            setTranscribing(false);
          }
        };
        reader.readAsDataURL(audioBlob);
      };

      recorder.start();
      setRecording(true);
    } catch {
      stopTracks();
      setRecording(false);
      setVoiceError('Could not access microphone. Please check browser permissions.');
    }
  };

  const quickPrompts =
    mode === 'maps'
      ? [
          'Find nearest APMC wholesale agricultural markets near Kolar, Karnataka',
          'Where are cold storage warehouses near Yeshwanthpur Bengaluru?',
          'Locate soil testing laboratories or agri kiosks near Mysuru',
        ]
      : [
          'What are today’s Tomato mandi prices?',
          'Which market do you recommend for Onion?',
          'Check the best active bid right now',
          'Explain my reward points and tools I can redeem',
        ];

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="rounded-xl border border-[#E2E8DF] bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#14231A]">
              Multilingual Gemini Advisor · Multi-Turn, Maps & Voice
            </h2>
            <p className="text-xs text-[#4A5D50] mt-0.5">
              Reply Language: <strong>{language.nativeName} ({language.name})</strong> · Models:{' '}
              <code>gemini-4-hydrogen</code> &amp; <code>gemini-3.5-transcribe</code>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMessages([getWelcomeMessage(user, language)])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3 py-2 text-xs font-semibold text-[#14231A] hover:bg-[#EEF2EA]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Thread
            </button>
            {!user && (
              <button
                onClick={onOpenAuth}
                className="rounded-lg bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] whitespace-nowrap"
              >
                Sign In to Chat
              </button>
            )}
          </div>
        </div>

        {/* Mode Switcher + Optional Location Grounding */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2E8DF]">
          <div className="inline-flex rounded-lg bg-[#EEF2EA] p-1">
            <button
              type="button"
              onClick={() => setMode('advisor')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'advisor'
                  ? 'bg-white text-[#14231A] shadow-xs'
                  : 'text-[#4A5D50] hover:text-[#14231A]'
              }`}
            >
              <Wrench className="h-3.5 w-3.5 text-[#15803D]" />
              Mandi & Bid Tools
            </button>
            <button
              type="button"
              onClick={() => setMode('maps')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'maps'
                  ? 'bg-white text-[#14231A] shadow-xs'
                  : 'text-[#4A5D50] hover:text-[#14231A]'
              }`}
            >
              <MapPin className="h-3.5 w-3.5 text-[#15803D]" />
              Google Maps Grounding
            </button>
          </div>

          {mode === 'maps' && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={requestLocation}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-3 py-1.5 font-medium text-[#14231A] hover:border-[#15803D]"
              >
                <Compass className="h-3.5 w-3.5 text-[#15803D]" />
                {coords ? 'Refresh GPS' : 'Use My Location'}
              </button>
              {geoStatus && <span className="text-[#4A5D50] font-mono-nums">{geoStatus}</span>}
            </div>
          )}
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((qp) => (
          <button
            key={qp}
            onClick={() => sendMessage(qp)}
            className="rounded-lg border border-[#E2E8DF] bg-white px-3 py-1.5 text-xs font-medium text-[#14231A] hover:border-[#15803D] transition-colors"
          >
            {qp}
          </button>
        ))}
      </div>

      {voiceError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          {voiceError}
        </div>
      )}

      {/* Multi-turn Scrollable Chat Transcript */}
      <div className="rounded-xl border border-[#E2E8DF] bg-white overflow-hidden">
        <div
          ref={chatScrollRef}
          className="p-6 space-y-4 max-h-[460px] overflow-y-auto bg-[#F7F8F5]"
        >
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#14231A] text-white'
                    : 'bg-white border border-[#E2E8DF] text-[#14231A]'
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>

                {/* Rendered Google Maps Grounding Sources & Snippets */}
                {m.role === 'assistant' && m.map_sources && m.map_sources.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[#E2E8DF] space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#15803D]">
                      Google Maps Grounding Sources
                    </div>
                    <div className="space-y-1.5">
                      {m.map_sources.map((src, sIdx) => (
                        <div
                          key={`${src.uri}-${sIdx}`}
                          className="rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] p-2.5 text-xs"
                        >
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#15803D] hover:underline"
                          >
                            {src.title}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          {src.snippets.length > 0 && (
                            <p className="text-[11px] text-[#4A5D50] mt-1">
                              {src.snippets[0]}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {m.role === 'assistant' && (
                  <div className="mt-2 pt-2 border-t border-[#E2E8DF] flex flex-wrap items-center justify-between gap-3 text-xs text-[#4A5D50]">
                    <div className="flex items-center gap-1.5">
                      {m.tools && m.tools.length > 0 && (
                        <span>
                          <Wrench className="inline h-3 w-3 mr-1" />
                          Tools: {m.tools.join(', ')}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => speakText(m.text)}
                      className="inline-flex items-center gap-1 font-medium text-[#15803D] hover:underline"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      {t.advisor_read_aloud}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-xs text-[#4A5D50]">
              {mode === 'maps'
                ? 'Querying Google Maps Grounding via Gemini...'
                : 'Consulting live mandi prices & database tools...'}
            </div>
          )}
          {transcribing && (
            <div className="text-xs text-[#15803D] font-medium">
              Transcribing voice recording with gemini-3.5-transcribe...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="border-t border-[#E2E8DF] bg-white p-4 flex items-center gap-2"
        >
          <button
            type="button"
            disabled={transcribing}
            onClick={handleToggleVoiceRecording}
            className={`rounded-lg px-3 py-2.5 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              recording
                ? 'bg-red-600 text-white'
                : 'border border-[#E2E8DF] bg-[#F7F8F5] text-[#14231A] hover:bg-[#EEF2EA]'
            } disabled:opacity-50`}
          >
            {recording ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop &amp; Transcribe
              </>
            ) : (
              <>
                <Mic className="h-4 w-4 text-[#15803D]" />
                {transcribing ? 'Transcribing...' : t.advisor_speak}
              </>
            )}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              mode === 'maps'
                ? 'Ask for nearby APMC markets, cold storage, or agri kiosks...'
                : t.advisor_placeholder
            }
            className="flex-1 rounded-lg border border-[#E2E8DF] px-3.5 py-2 text-sm focus:border-[#15803D] focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading || transcribing || !input.trim()}
            className="rounded-lg bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
