import React, { useEffect, useRef, useState } from 'react';
import { v1Api } from '../api/v1';
import type { AvatarConfig } from '../types';
import { AnimeAvatar, exportSvgToPng, FALLBACK_AVATAR } from './AnimeAvatar';
import { Avatar3D } from './Avatar3D';

interface AvatarStudioPageProps {
  initialConfig: AvatarConfig;
  onSaved: (config: AvatarConfig) => void;
}

const OPTIONS = {
  bodyTypes: [
    { id: 'slim', label: '纤细' },
    { id: 'standard', label: '标准' },
    { id: 'athletic', label: '活力' },
  ],
  faceShapes: [
    { id: 'oval', label: '鹅蛋脸' },
    { id: 'round', label: '圆脸' },
    { id: 'sharp', label: '瓜子脸' },
  ],
  skinTones: ['#FFF0E5', '#FDE2D2', '#F5CFA8', '#E5B887'],
  eyes: [
    { id: 'sparkle', label: '星辰大眼' },
    { id: 'calm', label: '清冷丹凤' },
    { id: 'cat', label: '灵动猫眼' },
    { id: 'gentle', label: '温柔下垂' },
  ],
  mouths: [
    { id: 'smile', label: '元气微笑' },
    { id: 'grin', label: '露齿笑' },
    { id: 'cat_mouth', label: '猫猫嘴' },
    { id: 'cool', label: '酷酷浅笑' },
  ],
  frontHairs: [
    { id: 'bangs', label: '齐刘海' },
    { id: 'side_part', label: '偏分' },
    { id: 'airy', label: '空气刘海' },
    { id: 'spiky', label: '碎发' },
    { id: 'curtain', label: '八字刘海' },
  ],
  backHairs: [
    { id: 'short', label: '短发' },
    { id: 'bob', label: '波波头' },
    { id: 'long_straight', label: '长直发' },
    { id: 'ponytail', label: '高马尾' },
    { id: 'twin_tails', label: '双马尾' },
  ],
  hairColors: ['#2B2D42', '#3B2F2F', '#9D174D', '#1D4ED8', '#0F766E', '#D97706', '#7C3AED'],
  tops: [
    { id: 'hoodie', label: '卫衣' },
    { id: 'shirt', label: '衬衫' },
    { id: 'tee', label: 'T恤' },
    { id: 'knit', label: '毛衣' },
    { id: 'sailor', label: '水手服' },
  ],
  topColors: ['#2563EB', '#EC4899', '#0F766E', '#EA580C', '#334155', '#7C3AED'],
  bottoms: [
    { id: 'jeans', label: '牛仔裤' },
    { id: 'shorts', label: '短裤' },
    { id: 'skirt', label: '百褶裙' },
    { id: 'cargo', label: '工装裤' },
  ],
  coats: [
    { id: 'none', label: '无外套' },
    { id: 'trench', label: '风衣' },
    { id: 'denim_jacket', label: '牛仔夹克' },
    { id: 'cardigan', label: '针织开衫' },
  ],
  hats: [
    { id: 'none', label: '无帽子' },
    { id: 'beret', label: '贝雷帽' },
    { id: 'cap', label: '棒球帽' },
    { id: 'beanie', label: '针织帽' },
  ],
  glasses: [
    { id: 'none', label: '无眼镜' },
    { id: 'round', label: '圆框' },
    { id: 'square', label: '方框' },
    { id: 'sunglasses', label: '墨镜' },
  ],
  accessories: [
    { id: 'none', label: '无装饰' },
    { id: 'camera', label: '胶片机' },
    { id: 'headphones', label: '耳机' },
    { id: 'scarf', label: '围巾' },
  ],
  bgColors: ['#DBEAFE', '#FCE7F3', '#CCFBF1', '#FEF3C7', '#E0E7FF', '#F1F5F9'],
};

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export const AvatarStudioPage: React.FC<AvatarStudioPageProps> = ({ initialConfig, onSaved }) => {
  const [config, setConfig] = useState<AvatarConfig>(initialConfig);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [fullBody, setFullBody] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [outfits, setOutfits] = useState<Array<{ id: number; name: string; config: AvatarConfig }>>([]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setConfig(initialConfig);
    v1Api
      .getAvatarOutfits()
      .then((r) => setOutfits(r.outfits))
      .catch(() => {});
  }, [initialConfig]);

  const randomize = () => {
    setConfig({
      ...config,
      bodyType: pick(OPTIONS.bodyTypes).id as AvatarConfig['bodyType'],
      faceShape: pick(OPTIONS.faceShapes).id as AvatarConfig['faceShape'],
      skinTone: pick(OPTIONS.skinTones),
      eyes: pick(OPTIONS.eyes).id as AvatarConfig['eyes'],
      mouth: pick(OPTIONS.mouths).id as AvatarConfig['mouth'],
      frontHair: pick(OPTIONS.frontHairs).id as AvatarConfig['frontHair'],
      backHair: pick(OPTIONS.backHairs).id as AvatarConfig['backHair'],
      hairColor: pick(OPTIONS.hairColors),
      top: pick(OPTIONS.tops).id as AvatarConfig['top'],
      topColor: pick(OPTIONS.topColors),
      bottom: pick(OPTIONS.bottoms).id as AvatarConfig['bottom'],
      coat: pick(OPTIONS.coats).id as AvatarConfig['coat'],
      hat: pick(OPTIONS.hats).id as AvatarConfig['hat'],
      glasses: pick(OPTIONS.glasses).id as AvatarConfig['glasses'],
      accessory: pick(OPTIONS.accessories).id as AvatarConfig['accessory'],
      bgColor: pick(OPTIONS.bgColors),
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await v1Api.saveAvatarConfig(config);
      onSaved(res.config);
      setStatusMsg('形象已保存并同步至地图标记与个人主页');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOutfit = async () => {
    try {
      await v1Api.saveAvatarOutfit(`穿搭 #${outfits.length + 1}`, config);
      const r = await v1Api.getAvatarOutfits();
      setOutfits(r.outfits);
      setStatusMsg('已保存为新穿搭方案');
    } catch {
      // ignore
    }
  };

  return (
    <div className="cm-page-container">
      <div className="cm-section-head" style={{ marginTop: 0 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>Avatar 形象工作室</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            2D 分层日系二次元换装 · 自动处理帽子与发型兼容遮挡 · 同步全站地图与社交卡片
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="cm-btn-secondary" onClick={randomize}>
            随机形象
          </button>
          <button type="button" className="cm-btn-secondary" onClick={() => setConfig(FALLBACK_AVATAR)}>
            恢复默认
          </button>
          <button
            type="button"
            className="cm-btn-secondary"
            onClick={() => {
              if (viewMode === '3d' && canvasRef.current) {
                const a = document.createElement('a');
                a.download = 'citymate-avatar-3d.png';
                a.href = canvasRef.current.toDataURL('image/png');
                a.click();
              } else {
                exportSvgToPng(svgRef.current);
              }
            }}
          >
            导出 PNG 头像
          </button>
          <button type="button" className="cm-btn-primary" disabled={saving} onClick={handleSave}>
            {saving ? '保存中...' : '保存形象'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="cm-card" style={{ background: '#eff6ff', borderColor: '#bfdbfe', marginBottom: 16 }}>
          <strong style={{ color: '#1d4ed8', fontSize: 13.5 }}>{statusMsg}</strong>
        </div>
      )}

      <div className="cm-grid-2" style={{ gridTemplateColumns: '340px 1fr' }}>
        {/* Preview Column */}
        <div className="cm-card" style={{ alignItems: 'center', textAlign: 'center' }}>
          {viewMode === '3d' ? (
            <Avatar3D config={config} size={240} autoRotate canvasRef={canvasRef} />
          ) : (
            <AnimeAvatar config={config} size={230} showFullBody={fullBody} svgRef={svgRef} />
          )}
          <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className={viewMode === '3d' ? 'cm-btn-primary' : 'cm-btn-secondary'}
              onClick={() => setViewMode('3d')}
            >
              3D 立体潮玩
            </button>
            <button
              type="button"
              className={viewMode === '2d' ? 'cm-btn-primary' : 'cm-btn-secondary'}
              onClick={() => setViewMode('2d')}
            >
              2D 平面
            </button>
            {viewMode === '2d' && (
              <button
                type="button"
                className="cm-btn-secondary"
                onClick={() => setFullBody((v) => !v)}
              >
                {fullBody ? '切为头像' : '切为全身'}
              </button>
            )}
            <button type="button" className="cm-btn-secondary" onClick={handleSaveOutfit}>
              存为穿搭
            </button>
          </div>
          {outfits.length > 0 && (
            <div style={{ width: '100%', textAlign: 'left', marginTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 6 }}>已保存穿搭</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {outfits.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    className="cm-btn-secondary"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setConfig(o.config)}
                  >
                    {o.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Customizer Controls */}
        <div className="cm-card" style={{ gap: 16 }}>
          <OptionRow
            label="五官与脸型"
            items={[
              {
                title: '脸型',
                options: OPTIONS.faceShapes,
                value: config.faceShape,
                onChange: (v) => setConfig({ ...config, faceShape: v as AvatarConfig['faceShape'] }),
              },
              {
                title: '眼睛',
                options: OPTIONS.eyes,
                value: config.eyes,
                onChange: (v) => setConfig({ ...config, eyes: v as AvatarConfig['eyes'] }),
              },
              {
                title: '嘴巴',
                options: OPTIONS.mouths,
                value: config.mouth,
                onChange: (v) => setConfig({ ...config, mouth: v as AvatarConfig['mouth'] }),
              },
            ]}
          />

          <OptionRow
            label="发型系统"
            items={[
              {
                title: '前发',
                options: OPTIONS.frontHairs,
                value: config.frontHair,
                onChange: (v) => setConfig({ ...config, frontHair: v as AvatarConfig['frontHair'] }),
              },
              {
                title: '后发',
                options: OPTIONS.backHairs,
                value: config.backHair,
                onChange: (v) => setConfig({ ...config, backHair: v as AvatarConfig['backHair'] }),
              },
            ]}
          />

          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>发色 / 肤色 / 背景</div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <ColorPicker label="发色" colors={OPTIONS.hairColors} value={config.hairColor} onChange={(c) => setConfig({ ...config, hairColor: c })} />
              <ColorPicker label="肤色" colors={OPTIONS.skinTones} value={config.skinTone} onChange={(c) => setConfig({ ...config, skinTone: c })} />
              <ColorPicker label="背景" colors={OPTIONS.bgColors} value={config.bgColor} onChange={(c) => setConfig({ ...config, bgColor: c })} />
            </div>
          </div>

          <OptionRow
            label="潮流穿搭"
            items={[
              {
                title: '上衣',
                options: OPTIONS.tops,
                value: config.top,
                onChange: (v) => setConfig({ ...config, top: v as AvatarConfig['top'] }),
              },
              {
                title: '下装',
                options: OPTIONS.bottoms,
                value: config.bottom,
                onChange: (v) => setConfig({ ...config, bottom: v as AvatarConfig['bottom'] }),
              },
              {
                title: '外套',
                options: OPTIONS.coats,
                value: config.coat,
                onChange: (v) => setConfig({ ...config, coat: v as AvatarConfig['coat'] }),
              },
            ]}
          />

          <ColorPicker
            label="上衣配色"
            colors={OPTIONS.topColors}
            value={config.topColor}
            onChange={(c) => setConfig({ ...config, topColor: c })}
          />

          <OptionRow
            label="配饰与装备"
            items={[
              {
                title: '帽子',
                options: OPTIONS.hats,
                value: config.hat,
                onChange: (v) => setConfig({ ...config, hat: v as AvatarConfig['hat'] }),
              },
              {
                title: '眼镜',
                options: OPTIONS.glasses,
                value: config.glasses,
                onChange: (v) => setConfig({ ...config, glasses: v as AvatarConfig['glasses'] }),
              },
              {
                title: '随身装备',
                options: OPTIONS.accessories,
                value: config.accessory,
                onChange: (v) => setConfig({ ...config, accessory: v as AvatarConfig['accessory'] }),
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

const OptionRow: React.FC<{
  label: string;
  items: Array<{
    title: string;
    options: Array<{ id: string; label: string }>;
    value: string;
    onChange: (v: string) => void;
  }>;
}> = ({ label, items }) => (
  <div>
    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>{label}</div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {items.map((item) => (
        <div key={item.title} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: '#64748b', width: 56 }}>{item.title}</span>
          {item.options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={item.value === opt.id ? 'cm-btn-primary' : 'cm-btn-secondary'}
              style={{ padding: '4px 10px', fontSize: 12 }}
              onClick={() => item.onChange(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  </div>
);

const ColorPicker: React.FC<{
  label: string;
  colors: string[];
  value: string;
  onChange: (c: string) => void;
}> = ({ label, colors, value, onChange }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
    <span style={{ fontSize: 12, color: '#64748b' }}>{label}</span>
    {colors.map((c) => (
      <button
        key={c}
        type="button"
        onClick={() => onChange(c)}
        style={{
          width: 22,
          height: 22,
          borderRadius: '50%',
          background: c,
          border: value === c ? '2.5px solid #1d4ed8' : '1px solid rgba(15,23,42,0.2)',
          cursor: 'pointer',
        }}
        aria-label={`${label} ${c}`}
      />
    ))}
  </div>
);
