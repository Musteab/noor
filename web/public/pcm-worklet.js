// Downmixes to mono, resamples to 16 kHz and emits 100 ms PCM16LE frames
// (1,600 samples, 3,200 bytes) plus a level reading for the UI.
class PcmWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0;
    this.frame = new Int16Array(1600);
    this.filled = 0;
    this.peak = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const len = input[0].length;
    const mono = new Float32Array(len);
    for (let c = 0; c < input.length; c++) {
      const ch = input[c];
      for (let i = 0; i < len; i++) mono[i] += ch[i] / input.length;
    }
    while (this.pos < len) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const a = mono[i];
      const b = i + 1 < len ? mono[i + 1] : a;
      let s = a + (b - a) * f;
      s = Math.max(-1, Math.min(1, s));
      const abs = Math.abs(s);
      if (abs > this.peak) this.peak = abs;
      this.frame[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.filled === 1600) {
        const out = this.frame.slice(0);
        this.port.postMessage({ pcm: out.buffer, level: this.peak }, [out.buffer]);
        this.filled = 0;
        this.peak = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= len;
    return true;
  }
}
registerProcessor("pcm-worklet", PcmWorklet);
