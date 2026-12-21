// Web Audio API 기반 오프라인 사운드 엔진 (외부 음원 파일 불필요)
(function (global) {
  class DroneAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.ready = false;
      this.master = null;
      this.osc1 = null;
      this.osc2 = null;
      this.propGain = null;
      this.filter = null;
      try {
        this.muted = localStorage.getItem('pre-drone-muted') === '1';
      } catch (e) {}
    }

    init() {
      if (this.ready) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.18;
        this.master.connect(this.ctx.destination);

        // 프로펠러 연속음 (부드러운 2중 발진기 + 저역 통과 필터)
        this.filter = this.ctx.createBiquadFilter();
        this.filter.type = 'lowpass';
        this.filter.frequency.value = 260;

        this.propGain = this.ctx.createGain();
        this.propGain.gain.value = 0;

        this.osc1 = this.ctx.createOscillator();
        this.osc1.type = 'sawtooth';
        this.osc1.frequency.value = 95;

        this.osc2 = this.ctx.createOscillator();
        this.osc2.type = 'triangle';
        this.osc2.frequency.value = 192;

        const subGain = this.ctx.createGain();
        subGain.gain.value = 0.45;

        this.osc1.connect(this.filter);
        this.osc2.connect(subGain);
        subGain.connect(this.filter);
        this.filter.connect(this.propGain);
        this.propGain.connect(this.master);

        this.osc1.start();
        this.osc2.start();
        this.ready = true;
      } catch (e) {}
    }

    setMuted(m) {
      this.muted = !!m;
      try {
        localStorage.setItem('pre-drone-muted', this.muted ? '1' : '0');
      } catch (e) {}
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.18, this.ctx.currentTime, 0.04);
      }
    }

    toggleMute() {
      this.init();
      this.setMuted(!this.muted);
      return this.muted;
    }

    // 매 프레임 프로펠러 회전수(spin: 0~1)와 상승/이동 강도에 맞춰 소리 갱신
    updateProp(spin, throttleInput, moveLoad) {
      if (!this.ready || !this.ctx) return;
      const t = this.ctx.currentTime;
      const active = Math.max(0, Math.min(1, spin));
      // throttleInput: -1(상승) ~ +1(하강)
      const pitchBoost = -throttleInput * 28 + moveLoad * 12;
      const baseFreq = 75 + active * 75 + pitchBoost * active;
      const cutoff = 180 + active * 260 + Math.max(0, pitchBoost) * 4;
      const vol = active * 0.10;

      this.osc1.frequency.setTargetAtTime(Math.max(40, baseFreq), t, 0.06);
      this.osc2.frequency.setTargetAtTime(Math.max(80, baseFreq * 2.02), t, 0.06);
      this.filter.frequency.setTargetAtTime(Math.max(120, cutoff), t, 0.06);
      this.propGain.gain.setTargetAtTime(vol, t, 0.08);
    }

    playTone(freq, dur, type, vol, delay) {
      this.init();
      if (!this.ready || !this.ctx || this.muted) return;
      const now = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(vol || 0.22, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    playArm() {
      this.playTone(392, 0.11, 'triangle', 0.22, 0);
      this.playTone(523.25, 0.11, 'triangle', 0.22, 0.09);
      this.playTone(659.25, 0.16, 'triangle', 0.24, 0.18);
    }

    playTakeoff() {
      this.playTone(440, 0.14, 'triangle', 0.22, 0);
      this.playTone(660, 0.18, 'triangle', 0.22, 0.1);
    }

    playLand() {
      this.playTone(520, 0.14, 'triangle', 0.2, 0);
      this.playTone(340, 0.22, 'triangle', 0.2, 0.11);
    }

    playMissionDone() {
      this.playTone(587.3, 0.12, 'sine', 0.25, 0);
      this.playTone(880, 0.22, 'sine', 0.25, 0.09);
    }

    playAllClear() {
      this.playTone(523.25, 0.14, 'triangle', 0.26, 0);
      this.playTone(659.25, 0.14, 'triangle', 0.26, 0.11);
      this.playTone(783.99, 0.16, 'triangle', 0.26, 0.22);
      this.playTone(1046.5, 0.36, 'triangle', 0.28, 0.34);
    }

    playBoundary() {
      this.playTone(220, 0.1, 'square', 0.08, 0);
    }
  }

  global.DroneAudio = DroneAudio;
})(window);
