export type VoiceTimbreId = 'shaonv' | 'yuanqi' | 'yujie' | 'shaonian' | 'zhiyu';

export interface VoiceTimbrePreset {
  id: VoiceTimbreId;
  label: string;
  desc: string;
  pitch: number;
  rate: number;
  preferGender: 'female' | 'male';
  sampleText: string;
}

export const VOICE_TIMBRES: VoiceTimbrePreset[] = [
  {
    id: 'shaonv',
    label: '清甜少女音',
    desc: '灵动清澈 · 元气陪伴',
    pitch: 1.32,
    rate: 1.08,
    preferGender: 'female',
    sampleText: '你好呀！我是你的栖境语音小搭子，今天想去哪座城市探索有趣的地方呢？',
  },
  {
    id: 'yuanqi',
    label: '元气甜妹音',
    desc: '活泼俏皮 · 治愈系',
    pitch: 1.46,
    rate: 1.13,
    preferGender: 'female',
    sampleText: '哇！发现一家超棒的宝藏咖啡馆，快带上相机跟我一起出发吧！',
  },
  {
    id: 'yujie',
    label: '温柔御姐音',
    desc: '知性舒缓 · 优雅从容',
    pitch: 0.94,
    rate: 0.96,
    preferGender: 'female',
    sampleText: '放慢脚步，我会为你规划好最舒适的路线与预算，安心享受这段旅程。',
  },
  {
    id: 'shaonian',
    label: '清朗少年音',
    desc: '阳光明快 · 活力出行',
    pitch: 1.06,
    rate: 1.04,
    preferGender: 'male',
    sampleText: '准备好了吗？路线和天气都查好了，周末一起去西湖边骑行拍照吧！',
  },
  {
    id: 'zhiyu',
    label: '沉稳播音腔',
    desc: '低沉磁性 · 深度导览',
    pitch: 0.86,
    rate: 0.92,
    preferGender: 'male',
    sampleText: '欢迎来到栖境城市同频，为您播报今日城市探索路线与全行业破界情报。',
  },
];

const TIMBRE_STORAGE_KEY = 'citymate_voice_timbre';

export function getSavedTimbre(): VoiceTimbreId {
  const saved = localStorage.getItem(TIMBRE_STORAGE_KEY) as VoiceTimbreId | null;
  if (saved && VOICE_TIMBRES.some((t) => t.id === saved)) return saved;
  return 'shaonv';
}

export function saveTimbre(id: VoiceTimbreId): void {
  localStorage.setItem(TIMBRE_STORAGE_KEY, id);
}

function pickBestChineseVoice(preferGender: 'female' | 'male'): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const zhVoices = voices.filter((v) => /zh|cmn|chinese/i.test(v.lang) || /chinese|中文|普通话|xiaoxiao|xiaoyi|yunxi|tingting/i.test(v.name));
  if (zhVoices.length === 0) return null;

  const femaleKeywords = /xiaoyi|xiaoxiao|tingting|mei-jia|sinji|yaoyao|huihui|female|女/i;
  const maleKeywords = /yunxi|yunjian|yunyang|kangkang|male|男/i;

  const preferred = zhVoices.find((v) =>
    preferGender === 'female' ? femaleKeywords.test(v.name) : maleKeywords.test(v.name)
  );
  return preferred || zhVoices[0];
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*#`>•📍★→]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 360);
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakText(
  text: string,
  timbreId: VoiceTimbreId = getSavedTimbre(),
  callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (err: string) => void }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onError?.('当前浏览器不支持语音合成');
    return false;
  }

  const clean = cleanTextForSpeech(text);
  if (!clean) return false;

  const preset = VOICE_TIMBRES.find((t) => t.id === timbreId) ?? VOICE_TIMBRES[0];
  window.speechSynthesis.cancel();

  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = 'zh-CN';
  utter.pitch = preset.pitch;
  utter.rate = preset.rate;
  utter.volume = 1;

  const voice = pickBestChineseVoice(preset.preferGender);
  if (voice) utter.voice = voice;

  utter.onstart = () => callbacks?.onStart?.();
  utter.onend = () => callbacks?.onEnd?.();
  utter.onerror = () => callbacks?.onEnd?.();

  window.speechSynthesis.speak(utter);
  return true;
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
