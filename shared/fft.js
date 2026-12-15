(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FFT = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  class FFT {
    constructor(size) {
      if (!Number.isInteger(size) || size < 2 || (size & (size - 1)) !== 0) {
        throw new Error('FFT size must be a power of two');
      }
      this.size = size;
      this.rev = new Uint32Array(size);
      this.cos = new Float64Array(size / 2);
      this.sin = new Float64Array(size / 2);

      const bits = Math.log2(size);
      for (let i = 0; i < size; i++) {
        let value = i;
        let reversed = 0;
        for (let bit = 0; bit < bits; bit++) {
          reversed = (reversed << 1) | (value & 1);
          value >>= 1;
        }
        this.rev[i] = reversed;
      }

      for (let i = 0; i < size / 2; i++) {
        const angle = (2 * Math.PI * i) / size;
        this.cos[i] = Math.cos(angle);
        this.sin[i] = Math.sin(angle);
      }
    }

    transform(re, im) {
      const n = this.size;
      const rev = this.rev;

      for (let i = 0; i < n; i++) {
        const j = rev[i];
        if (j > i) {
          let t = re[i];
          re[i] = re[j];
          re[j] = t;
          t = im[i];
          im[i] = im[j];
          im[j] = t;
        }
      }

      for (let length = 2; length <= n; length <<= 1) {
        const half = length >> 1;
        const step = n / length;
        for (let start = 0; start < n; start += length) {
          for (let j = 0; j < half; j++) {
            const k = j * step;
            const cos = this.cos[k];
            const sin = this.sin[k];
            const a = start + j;
            const b = a + half;
            const tr = re[b] * cos + im[b] * sin;
            const ti = im[b] * cos - re[b] * sin;
            re[b] = re[a] - tr;
            im[b] = im[a] - ti;
            re[a] += tr;
            im[a] += ti;
          }
        }
      }
    }
  }

  return FFT;
});
