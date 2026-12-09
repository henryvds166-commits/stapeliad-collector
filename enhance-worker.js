// Stapeliad Collector - runs photo enhancement off the main screen so the camera stays smooth.
importScripts('enhance-engine.js');
self.onmessage = (e) => {
  const m = e.data;
  try {
    const src = new Uint8ClampedArray(m.buf);
    const r = enhance(src, m.w, m.h, { style: m.style, label: m.label, amount: m.amount });
    self.postMessage({ id: m.id, ok: true, w: m.w, h: m.h, buf: r.out.buffer, ev: r.ev, clipped: r.clipped }, [r.out.buffer]);
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, msg: String((err && err.message) || err) });
  }
};
