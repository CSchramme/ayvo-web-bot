// Ton-Brücke im Browser (läuft im Audio-Thread): schneidet das Mikrofon in 20-ms-Blöcke (16 kHz, 16 Bit, 320 Samples) für den Server
// und spielt die Blöcke ab, die vom Server kommen (Ton aus dem Discord-Kanal).
class Bridge extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = []; this.cur = null; this.pos = 0; this.acc = new Float32Array(320); this.n = 0;
    this.port.onmessage = (e) => { if (this.queue.length > 25) this.queue.splice(0, this.queue.length - 8); this.queue.push(e.data); };
  }
  process(inputs, outputs) {
    const inp = inputs[0] && inputs[0][0], out = outputs[0][0];
    if (inp) {
      for (let i = 0; i < inp.length; i++) {
        this.acc[this.n++] = inp[i];
        if (this.n === 320) {
          const s = new Int16Array(320);
          for (let k = 0; k < 320; k++) { const v = Math.max(-1, Math.min(1, this.acc[k])); s[k] = v < 0 ? v * 32768 : v * 32767; }
          this.port.postMessage(s.buffer, [s.buffer]);
          this.n = 0;
        }
      }
    }
    for (let i = 0; i < out.length; i++) {
      if (!this.cur || this.pos >= this.cur.length) { this.cur = this.queue.shift() || null; this.pos = 0; }
      out[i] = this.cur ? this.cur[this.pos++] / 32768 : 0;
    }
    return true;
  }
}
registerProcessor('ayvo-bridge', Bridge);
