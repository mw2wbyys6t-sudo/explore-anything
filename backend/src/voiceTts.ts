import crypto from 'node:crypto';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export type VoiceTimbreId = 'shaonv' | 'yuanqi' | 'yujie' | 'shaonian' | 'zhiyu';

interface VoiceMapping {
  voiceName: string;
  pitch: string;
  rate: string;
}

const TIMBRE_MAP: Record<VoiceTimbreId, VoiceMapping> = {
  shaonv: {
    voiceName: 'zh-CN-XiaoyiNeural',
    pitch: '+6%',
    rate: '+4%',
  },
  yuanqi: {
    voiceName: 'zh-TW-HsiaoChenNeural',
    pitch: '+8%',
    rate: '+6%',
  },
  yujie: {
    voiceName: 'zh-CN-XiaoxiaoNeural',
    pitch: '-4%',
    rate: '-3%',
  },
  shaonian: {
    voiceName: 'zh-CN-YunxiNeural',
    pitch: '+3%',
    rate: '+4%',
  },
  zhiyu: {
    voiceName: 'zh-CN-YunyangNeural',
    pitch: '-4%',
    rate: '-4%',
  },
};

// In-memory LRU audio cache (max 80 entries) to make repeated auditions & replies instant
const audioCache = new Map<string, Buffer>();

export async function synthesizeNeuralSpeech(text: string, timbreId: string): Promise<Buffer> {
  const cleanText = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*#`>•📍★→]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);

  if (!cleanText) {
    throw new Error('播报文本不能为空');
  }

  const key = (timbreId in TIMBRE_MAP ? timbreId : 'shaonv') as VoiceTimbreId;
  const mapping = TIMBRE_MAP[key];
  const cacheKey = crypto.createHash('sha1').update(`${key}:${cleanText}`).digest('hex');

  const cached = audioCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(mapping.voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(cleanText, {
      pitch: mapping.pitch,
      rate: mapping.rate,
    });

    const chunks: Buffer[] = [];
    for await (const chunk of audioStream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const buffer = Buffer.concat(chunks);
    if (buffer.length === 0) {
      throw new Error('语音流返回为空');
    }

    if (audioCache.size >= 80) {
      const oldestKey = audioCache.keys().next().value;
      if (oldestKey) audioCache.delete(oldestKey);
    }
    audioCache.set(cacheKey, buffer);
    return buffer;
  } finally {
    tts.close();
  }
}
