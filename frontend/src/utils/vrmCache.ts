export type BuiltinVrmId = 'vroid_a' | 'vroid_b' | 'vroid_c';

export interface VrmModelPreset {
  id: BuiltinVrmId;
  name: string;
  subtitle: string;
  url: string;
  recommendedTimbre: 'shaonv' | 'yuanqi' | 'yujie' | 'shaonian' | 'zhiyu';
  bgColor: string;
}

export const VRM_PRESETS: VrmModelPreset[] = [
  {
    id: 'vroid_a',
    name: '樱落 · 元气少女',
    subtitle: 'VRoid 官方精致二次元少女 · 适合清甜少女音',
    url: '/models/vroid_a.vrm',
    recommendedTimbre: 'shaonv',
    bgColor: '#FCE7F3',
  },
  {
    id: 'vroid_b',
    name: '墨染 · 潮流御姐',
    subtitle: 'VRoid 官方都市潮流女角 · 适合温柔御姐音',
    url: '/models/vroid_b.vrm',
    recommendedTimbre: 'yujie',
    bgColor: '#DBEAFE',
  },
  {
    id: 'vroid_c',
    name: '云栖 · 清朗少年',
    subtitle: 'VRoid 官方阳光日系少年 · 适合清朗少年音',
    url: '/models/vroid_c.vrm',
    recommendedTimbre: 'shaonian',
    bgColor: '#CCFBF1',
  },
];

const bufferCache = new Map<string, Promise<ArrayBuffer>>();

export function fetchVrmBuffer(url: string): Promise<ArrayBuffer> {
  const existing = bufferCache.get(url);
  if (existing) return existing;
  const p = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`模型加载失败 (${res.status})`);
    return res.arrayBuffer();
  });
  bufferCache.set(url, p);
  return p;
}

let customUploadedBuffer: ArrayBuffer | null = null;
let customUploadedName = '';

export function setCustomVrmFile(buffer: ArrayBuffer, name: string): void {
  customUploadedBuffer = buffer;
  customUploadedName = name;
}

export function getCustomVrmFile(): { buffer: ArrayBuffer; name: string } | null {
  if (!customUploadedBuffer) return null;
  return { buffer: customUploadedBuffer, name: customUploadedName };
}

export function clearCustomVrmFile(): void {
  customUploadedBuffer = null;
  customUploadedName = '';
}
