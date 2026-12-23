/**
 * Lightweight Web Audio synthesizer for tactile alchemy sound effects.
 * Zero external audio files required; gracefully disabled if unsupported.
 */
(function () {
  "use strict";

  class AlchemyAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
    }

    ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone({ freq, endFreq = null, duration = 0.14, type = "sine", gain = 0.08, delay = 0 }) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }

      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + 0.015);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    playSelect(slotIndex = 0) {
      const base = slotIndex === 0 ? 440 : 523.25;
      this.playTone({ freq: base, endFreq: base * 1.06, duration: 0.1, type: "triangle", gain: 0.065 });
    }

    playClear() {
      this.playTone({ freq: 340, endFreq: 210, duration: 0.12, type: "sine", gain: 0.045 });
    }

    playDiscover() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        this.playTone({
          freq,
          duration: i === notes.length - 1 ? 0.55 : 0.24,
          type: i % 2 === 0 ? "triangle" : "sine",
          gain: i === notes.length - 1 ? 0.09 : 0.065,
          delay: i * 0.075,
        });
      });
    }

    playAlreadyKnown() {
      this.playTone({ freq: 440, duration: 0.14, type: "sine", gain: 0.055 });
      this.playTone({ freq: 554.37, duration: 0.22, type: "sine", gain: 0.05, delay: 0.08 });
    }

    playNoReaction() {
      this.playTone({ freq: 210, endFreq: 130, duration: 0.22, type: "sawtooth", gain: 0.032 });
      this.playTone({ freq: 165, endFreq: 105, duration: 0.24, type: "triangle", gain: 0.04, delay: 0.05 });
    }

    playVictory() {
      const chord = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
      chord.forEach((freq, i) => {
        this.playTone({
          freq,
          duration: 0.85,
          type: "triangle",
          gain: 0.065,
          delay: i * 0.09,
        });
      });
    }
  }

  window.AlchemyAudio = AlchemyAudio;
})();
