export type VoiceTimbreId = 'shaonv' | 'yuanqi' | 'yujie' | 'shaonian' | 'zhiyu';

export interface VoiceTimbrePreset {
  id: VoiceTimbreId;
  label: string;
  desc: string;
  neuralVoice: string;
  pitch: number;
  rate: number;
  preferGender: 'female' | 'male';
  sampleText: string;
}

export const VOICE_TIMBRES: VoiceTimbrePreset[] = [
  {
    id: 'shaonv',
    label: '清甜少女音',
    desc: 'XiaoyiNeural · 二次元活泼少女音',
    neuralVoice: 'zh-CN-XiaoyiNeural',
    pitch: 1.28,
    rate: 1.06,
    preferGender: 'female',
    sampleText: '你好呀！我是你的栖境语音小搭子，今天想去哪座城市探索有趣的地方呢？',
  },
  {
    id: 'yuanqi',
    label: '元气甜妹音',
    desc: 'HsiaoChenNeural · 甜美软萌元气音',
    neuralVoice: 'zh-TW-HsiaoChenNeural',
    pitch: 1.38,
    rate: 1.1,
    preferGender: 'female',
    sampleText: '哇！发现一家超棒的宝藏咖啡馆，快带上相机跟我一起出发吧！',
  },
  {
    id: 'yujie',
    label: '温柔御姐音',
    desc: 'XiaoxiaoNeural · 知性温柔御姐音',
    neuralVoice: 'zh-CN-XiaoxiaoNeural',
    pitch: 0.96,
    rate: 0.97,
    preferGender: 'female',
    sampleText: '放慢脚步，我会为你规划好最舒适的路线与预算，安心享受这段旅程。',
  },
  {
    id: 'shaonian',
    label: '清朗少年音',
    desc: 'YunxiNeural · 阳光清朗少年音',
    neuralVoice: 'zh-CN-YunxiNeural',
    pitch: 1.05,
    rate: 1.04,
    preferGender: 'male',
    sampleText: '准备好了吗？路线和天气都查好了，周末一起去西湖边骑行拍照吧！',
  },
  {
    id: 'zhiyu',
    label: '沉稳播音腔',
    desc: 'YunyangNeural · 沉稳磁性导览音',
    neuralVoice: 'zh-CN-YunyangNeural',
    pitch: 0.88,
    rate: 0.95,
    preferGender: 'male',
    sampleText: '欢迎来到栖境城市同频，为您播报今日城市探索路线与全行业破界情报。',
  },
];

const TIMBRE_STORAGE_KEY = 'citymate_voice_timbre';
const CUSTOM_AUDIO_PREFIX = 'citymate_custom_audio_';

// In-memory store for custom uploaded audio URLs + names (supports large files in-session + localStorage for <2.5MB)
const customAudioMap = new Map<VoiceTimbreId, { url: string; name: string }>();

let currentAudio: HTMLAudioElement | null = null;
let currentBlobUrl: string | null = null;
let speakSeq = 0;

export function getSavedTimbre(): VoiceTimbreId {
  const saved = localStorage.getItem(TIMBRE_STORAGE_KEY) as VoiceTimbreId | null;
  if (saved && VOICE_TIMBRES.some((t) => t.id === saved)) return saved;
  return 'shaonv';
}

export function saveTimbre(id: VoiceTimbreId): void {
  localStorage.setItem(TIMBRE_STORAGE_KEY, id);
}

export async function setCustomTimbreAudio(id: VoiceTimbreId, file: File): Promise<string> {
  const objUrl = URL.createObjectURL(file);
  customAudioMap.set(id, { url: objUrl, name: file.name });

  // Persist smaller files in localStorage so replacement survives refresh
  if (file.size <= 2 * 1024 * 1024) {
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('读取音频失败'));
        reader.readAsDataURL(file);
      });
      localStorage.setItem(`${CUSTOM_AUDIO_PREFIX}${id}`, JSON.stringify({ url: dataUrl, name: file.name }));
    } catch {
      // Ignore quota exceeded
    }
  }
  return file.name;
}

export function getCustomTimbreAudio(id: VoiceTimbreId): { url: string; name: string } | null {
  const mem = customAudioMap.get(id);
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(`${CUSTOM_AUDIO_PREFIX}${id}`);
    if (raw) {
      const parsed = JSON.parse(raw) as { url: string; name: string };
      customAudioMap.set(id, parsed);
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearCustomTimbreAudio(id: VoiceTimbreId): void {
  customAudioMap.delete(id);
  localStorage.removeItem(`${CUSTOM_AUDIO_PREFIX}${id}`);
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*#`>•📍★→]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
}

export function stopSpeaking(): void {
  speakSeq++;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  if (currentBlobUrl) {
    URL.revokeObjectURL(currentBlobUrl);
    currentBlobUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function playAudioUrl(
  url: string,
  revokeOnEnd: boolean,
  seq: number,
  callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (err: string) => void }
): Promise<boolean> {
  return new Promise((resolve) => {
    if (seq !== speakSeq) {
      if (revokeOnEnd) URL.revokeObjectURL(url);
      resolve(false);
      return;
    }

    const audio = new Audio(url);
    currentAudio = audio;
    if (revokeOnEnd) currentBlobUrl = url;

    audio.onplay = () => {
      if (seq === speakSeq) callbacks?.onStart?.();
    };
    audio.onended = () => {
      if (revokeOnEnd) {
        URL.revokeObjectURL(url);
        if (currentBlobUrl === url) currentBlobUrl = null;
      }
      if (currentAudio === audio) currentAudio = null;
      if (seq === speakSeq) callbacks?.onEnd?.();
      resolve(true);
    };
    audio.onerror = () => {
      if (revokeOnEnd) {
        URL.revokeObjectURL(url);
        if (currentBlobUrl === url) currentBlobUrl = null;
      }
      if (currentAudio === audio) currentAudio = null;
      resolve(false);
    };

    audio
      .play()
      .then(() => {
        if (seq === speakSeq) callbacks?.onStart?.();
      })
      .catch((err) => {
        if (revokeOnEnd) {
          URL.revokeObjectURL(url);
          if (currentBlobUrl === url) currentBlobUrl = null;
        }
        callbacks?.onError?.(err instanceof Error ? err.message : '音频播放受限，请先点击页面交互');
        callbacks?.onEnd?.();
        resolve(false);
      });
  });
}

function fallbackBrowserSpeech(
  text: string,
  timbreId: VoiceTimbreId,
  callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (err: string) => void }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onError?.('语音合成不可用');
    callbacks?.onEnd?.();
    return false;
  }
  const preset = VOICE_TIMBRES.find((t) => t.id === timbreId) ?? VOICE_TIMBRES[0];
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'zh-CN';
  utter.pitch = preset.pitch;
  utter.rate = preset.rate;
  utter.onstart = () => callbacks?.onStart?.();
  utter.onend = () => callbacks?.onEnd?.();
  utter.onerror = () => callbacks?.onEnd?.();
  window.speechSynthesis.speak(utter);
  return true;
}

export async function playTimbreSample(
  timbreId: VoiceTimbreId,
  callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (err: string) => void }
): Promise<boolean> {
  const custom = getCustomTimbreAudio(timbreId);
  if (custom) {
    stopSpeaking();
    const seq = ++speakSeq;
    return playAudioUrl(custom.url, false, seq, callbacks);
  }
  const preset = VOICE_TIMBRES.find((t) => t.id === timbreId) ?? VOICE_TIMBRES[0];
  return speakText(preset.sampleText, timbreId, callbacks);
}

export async function speakText(
  text: string,
  timbreId: VoiceTimbreId = getSavedTimbre(),
  callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (err: string) => void }
): Promise<boolean> {
  const clean = cleanTextForSpeech(text);
  if (!clean) return false;

  stopSpeaking();
  const seq = ++speakSeq;

  try {
    const res = await fetch('/api/v1/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, timbre: timbreId }),
    });
    if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
    if (seq !== speakSeq) return false;

    const blob = await res.blob();
    if (blob.size < 100) throw new Error('Empty audio stream');
    const url = URL.createObjectURL(blob);
    const played = await playAudioUrl(url, true, seq, callbacks);
    if (played) return true;
  } catch {
    if (seq !== speakSeq) return false;
  }

  return fallbackBrowserSpeech(clean, timbreId, callbacks);
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startVoiceRecognition(handlers: {
  onInterim?: (text: string) => void;
  onFinal: (text: string) => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}): () => void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!SpeechRec) {
    handlers.onError?.('当前浏览器暂不支持麦克风语音识别，建议使用 Chrome 或 Edge 浏览器，或直接输入文字体验语音播报。');
    handlers.onEnd?.();
    return () => {};
  }

  const recognition = new SpeechRec();
  recognition.lang = 'zh-CN';
  recognition.continuous = false;
  recognition.interimResults = true;

  let finalTranscript = '';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  recognition.onresult = (event: any) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      if (res.isFinal) {
        finalTranscript += res[0].transcript;
      } else {
        interim += res[0].transcript;
      }
    }
    if (interim) handlers.onInterim?.(interim);
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  recognition.onerror = (event: any) => {
    const code = event?.error || 'unknown';
    const msg =
      code === 'not-allowed'
        ? '麦克风权限被拒绝，请在浏览器地址栏允许麦克风访问'
        : code === 'no-speech'
          ? '未检测到说话声音，请靠近麦克风重试'
          : `语音识别中断 (${code})`;
    handlers.onError?.(msg);
  };

  recognition.onend = () => {
    if (finalTranscript.trim()) {
      handlers.onFinal(finalTranscript.trim());
    }
    handlers.onEnd?.();
  };

  try {
    recognition.start();
  } catch {
    handlers.onError?.('无法启动麦克风识别');
    handlers.onEnd?.();
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}
