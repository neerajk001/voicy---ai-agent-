'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export function useSpeech(voicePreference?: string | null) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const available =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';
    setSupported(available);
    if (!available) return;
    const refreshVoices = () => setVoices(window.speechSynthesis.getVoices());
    refreshVoices();
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', refreshVoices);
  }, []);

  const cancel = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    utteranceRef.current = null;
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string, onEnd?: () => void): boolean => {
      if (!supported || text.trim().length === 0) {
        return false;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const preferredVoice = voicePreference?.trim()
        ? voices.find(
            (voice) =>
              voice.name === voicePreference ||
              voice.voiceURI === voicePreference ||
              voice.lang.toLowerCase() === voicePreference.toLowerCase(),
          )
        : undefined;
      if (preferredVoice) utterance.voice = preferredVoice;
      utterance.onend = () => {
        utteranceRef.current = null;
        setSpeaking(false);
        onEnd?.();
      };
      utterance.onerror = () => {
        utteranceRef.current = null;
        setSpeaking(false);
        onEnd?.();
      };
      utteranceRef.current = utterance;
      setSpeaking(true);
      window.speechSynthesis.speak(utterance);
      return true;
    },
    [supported, voicePreference, voices],
  );

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return { supported, speaking, speak, cancel, voices };
}
