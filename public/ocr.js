// Reads account names from screenshots on the visitor's device. The reader (about 7 MB) loads only when used.
import { namesFromText } from './import.js';
let worker;
const load = () => worker ||= (async () => {
  await new Promise((ok, no) => document.head.append(Object.assign(document.createElement('script'), { src: 'ocr/tesseract.min.js', onload: ok, onerror: () => no(new Error('the reader did not load')) })));
  const at = p => new URL('ocr/' + p, location.origin).href;
  const w = await Tesseract.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: location.origin + '/ocr', workerBlobURL: false });
  await w.setParameters({ tessedit_pageseg_mode: '11' }); // scattered text, which suits a list with buttons
  return w;
})().catch(e => { worker = null; throw e; });
async function readable(file) { // larger, gray, dark text on light
  const img = await createImageBitmap(file), k = Math.min(3, Math.max(1, 1400 / img.width));
  const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k }), x = c.getContext('2d');
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data; let sum = 0;
  for (let i = 0; i < p.length; i += 4) sum += p[i] = p[i + 1] = p[i + 2] = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11;
  if (sum / (p.length / 4) < 110) for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255 - p[i];
  x.putImageData(d, 0, 0); return c;
}
export async function namesFromImages(files, tell) {
  tell('Getting the screenshot reader ready.');
  const w = await load(), names = new Set(); let n = 0;
  for (const f of files) { tell(`Reading screenshot ${++n} of ${files.length}.`); for (const h of namesFromText((await w.recognize(await readable(f))).data.text, true)) names.add(h); }
  return [...names];
}
