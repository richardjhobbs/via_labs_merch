// Voice input fallback that needs no server and no key: Whisper running in the browser (transformers.js,
// WebAssembly). Used only when /api/transcribe fails. The script comes from jsdelivr and the model weights
// (about 80 MB, cached by the browser after the first use) from Hugging Face; the audio never leaves the device.
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
const MODEL = 'onnx-community/whisper-base';
const WHISPER_LANG: Record<string, string> = { en: 'english', de: 'german', bn: 'bengali', zh: 'chinese', vi: 'vietnamese', es: 'spanish', ja: 'japanese' };

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text?: string } | { text?: string }[]>;
let loading: Promise<Asr> | null = null;

export function preloadLocalStt(): Promise<Asr> {
  if (!loading) {
    loading = (async () => {
      const T = await import(/* webpackIgnore: true */ LIB) as { pipeline: (task: string, model: string, opts: Record<string, unknown>) => Promise<Asr> };
      return T.pipeline('automatic-speech-recognition', MODEL, { dtype: 'q8', device: 'wasm' });
    })();
    loading.catch(() => { loading = null; }); // let a later tap try again
  }
  return loading;
}

async function toPcm16k(blob: Blob): Promise<Float32Array> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    if (buf.numberOfChannels === 1) return buf.getChannelData(0);
    const a = buf.getChannelData(0), b = buf.getChannelData(1), out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
    return out;
  } finally { void ctx.close(); }
}

export async function transcribeLocally(blob: Blob, lang: string): Promise<string> {
  const [asr, pcm] = await Promise.all([preloadLocalStt(), toPcm16k(blob)]);
  const r = await asr(pcm, { language: WHISPER_LANG[lang] || 'english', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
  const text = Array.isArray(r) ? r.map((x) => x.text || '').join(' ') : r.text || '';
  return text.replace(/\s+/g, ' ').trim();
}
