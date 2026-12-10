import type { BannerKind } from '../engine/types';

const VOICE_KEY = 'tl_voice_enabled';

const BANNER_CALLOUTS: Record<BannerKind, string> = {
  CHOP: 'Chặt heo!',
  DOUBLE_CHOP: 'Chặt heo!',
  FOUR_OF_A_KIND: 'Tứ quý!',
  THREE_CONSECUTIVE_PAIRS: 'Ba đôi thông!',
  FOUR_CONSECUTIVE_PAIRS: 'Bốn đôi thông!',
  TOI_TRANG: 'Tới trắng!',
  CONG: 'Cóng rồi!',
};

class VietnameseVoiceEngine {
  private enabled = true;
  private cachedVoice: SpeechSynthesisVoice | null = null;

  constructor() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(VOICE_KEY);
        if (stored === '0') this.enabled = false;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        this.pickVietnameseVoice();
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          this.pickVietnameseVoice();
        });
      }
    } catch {
      // ignore unsupported environments
    }
  }

  private pickVietnameseVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return null;
    }
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return this.cachedVoice;

      const exact = voices.find((v) => v.lang.toLowerCase() === 'vi-vn');
      const loose = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
      this.cachedVoice = exact ?? loose ?? null;
      return this.cachedVoice;
    } catch {
      return null;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(VOICE_KEY, next ? '1' : '0');
      }
      if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }

  toggleEnabled(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  speak(text: string): void {
    if (!this.enabled || typeof window === 'undefined') return;
    if (
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'vi-VN';
      utterance.rate = 1.06;
      utterance.pitch = 1.04;
      utterance.volume = 0.92;
      const viVoice = this.pickVietnameseVoice();
      if (viVoice) {
        utterance.voice = viVoice;
      }
      synth.speak(utterance);
    } catch {
      // ignore speech synthesis restrictions
    }
  }

  announceBanner(kind: BannerKind): void {
    const phrase = BANNER_CALLOUTS[kind];
    if (phrase) {
      this.speak(phrase);
    }
  }

  announceFirstPlace(): void {
    this.speak('Nhất rồi!');
  }
}

export const voiceEngine = new VietnameseVoiceEngine();
