import React from 'react';
import type { CommercialAnalysisResult, CommercialReportRecord } from '../types';
import { BriefcaseIcon, CheckIcon, DownloadIcon } from './Icons';

interface CommercialPanelProps {
  analysis: CommercialAnalysisResult | null;
  categoryQuery: string;
  onChangeCategoryQuery: (q: string) => void;
  onRunAnalysis: (cat?: string) => void;
  onFocusSpot: (lng: number, lat: number) => void;
  onSaveReport: () => void;
  savedReports: CommercialReportRecord[];
  loading: boolean;
  reportSavedFlag: boolean;
}

const PRESET_CATEGORIES = [
  '精品咖啡与茶饮',
  '文创书店与自习',
  '夜间餐酒Bistro',
  '手作体验买手店',
  '社群运动攀岩',
];

export const CommercialPanel: React.FC<CommercialPanelProps> = ({
  analysis,
  categoryQuery,
  onChangeCategoryQuery,
  onRunAnalysis,
  onFocusSpot,
  onSaveReport,
  savedReports,
  loading,
  reportSavedFlag,
}) => {
  const handleDownloadMarkdown = () => {
    if (!analysis) return;
    const blob = new Blob([analysis.markdownReport], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysis.city}-${analysis.targetCategory}-选址洞察简报.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="drawer-body">
      <div className="intent-banner commercial">
        <strong>商业价值引擎：</strong>
        融合高德 POI 供给分布、连锁占比、客单价带与周边配套活力，识别选址蓝海缺口与可落地商业变现路径。
      </div>

      {/* Category Picker */}
      <div className="section-block">
        <h3 className="section-title">
          <span>目标评估业态 / 赛道</span>
          <BriefcaseIcon size={15} />
        </h3>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            id="input-commercial-category"
            type="text"
            className="form-input"
            style={{ flex: 1, height: 34 }}
            value={categoryQuery}
            onChange={(e) => onChangeCategoryQuery(e.target.value)}
            placeholder="输入想开店或洞察的业态，如：精品咖啡"
          />
          <button
            id="btn-run-commercial"
            type="button"
            className="btn-commercial"
            disabled={loading}
            onClick={() => onRunAnalysis()}
          >
            {loading ? '测算中…' : '评估'}
          </button>
        </div>
        <div className="domain-filter-row">
          {PRESET_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`filter-pill ${categoryQuery === cat ? 'active' : ''}`}
              onClick={() => {
                onChangeCategoryQuery(cat);
                onRunAnalysis(cat);
              }}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {analysis && (
        <>
          {/* Headline Score + Key Tiles */}
          <div className="metric-grid">
            <div className="metric-tile">
              <div className="metric-label">综合机会指数</div>
              <div className="metric-value" style={{ color: 'var(--accent-commercial)' }}>
                {analysis.opportunityScore}
                <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 4 }}>/ 100</span>
              </div>
              <div className="metric-sub">评级：{analysis.opportunityGrade}</div>
            </div>
            <div className="metric-tile">
              <div className="metric-label">同类竞品 / 连锁率</div>
              <div className="metric-value">
                {analysis.competitorCount} 家
              </div>
              <div className="metric-sub">连锁占 {analysis.chainSharePct}% · 均分 {analysis.avgRating}</div>
            </div>
            <div className="metric-tile">
              <div className="metric-label">供给饱和度</div>
              <div className="metric-value">{analysis.saturationIndex}%</div>
              <div className="metric-sub">服务品质缺口：{analysis.qualityGapIndex}/100</div>
            </div>
            <div className="metric-tile">
              <div className="metric-label">客群活力指数</div>
              <div className="metric-value" style={{ color: 'var(--accent-jade)' }}>
                {analysis.catchmentVitalityIndex}
              </div>
              <div className="metric-sub">均价 ¥{analysis.avgCost ?? '--'} / 人</div>
            </div>
          </div>

          {/* Price Distribution SVG Bar Chart */}
          <div className="section-block">
            <h3 className="section-title">
              <span>价格带结构与空白机会</span>
              <span style={{ fontSize: 11.5, color: 'var(--accent-commercial)' }}>
                {analysis.districtLabel}
              </span>
            </h3>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-secondary)' }}>
              建议切入带：<strong>{analysis.recommendedPriceBand}</strong>
            </p>
            {analysis.priceDistribution.map((b) => (
              <div key={b.band} className="bar-row">
                <div className="bar-row-head">
                  <span>{b.band}</span>
                  <span>
                    {b.count} 家 ({b.pct}%)
                  </span>
                </div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${Math.max(4, b.pct)}%` }} />
                </div>
              </div>
            ))}
          </div>

          {/* Ecosystem & Peak Windows */}
          <div className="section-block">
            <h3 className="section-title">周边客群构成与高峰时段</h3>
            {analysis.ecosystemComposition.map((eco) => (
              <div key={eco.label} style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span>
                  <strong>{eco.label}</strong> · <span style={{ color: 'var(--ink-secondary)' }}>{eco.role}</span>
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{eco.count}</span>
              </div>
            ))}
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 6, marginTop: 2, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {analysis.peakPeriods.map((pk) => (
                <div key={pk.window} className="bar-row">
                  <div className="bar-row-head">
                    <span>{pk.window}</span>
                    <span>活跃 {pk.score}</span>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${pk.score}%`, background: 'var(--accent-jade)' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Strategic Insights & Recommended Spots */}
          <div className="section-block">
            <h3 className="section-title">选址研判与建议落位</h3>
            {analysis.strategicInsights.map((ins, i) => (
              <p key={i} style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
                • {ins}
              </p>
            ))}
            {analysis.riskWarnings.map((risk, i) => (
              <p key={i} style={{ margin: 0, fontSize: 12, lineHeight: 1.45, color: '#8F381A' }}>
                ! 风险提示：{risk}
              </p>
            ))}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
              {analysis.recommendedSpots.map((spot) => (
                <button
                  key={spot.name}
                  type="button"
                  className="btn-ghost"
                  style={{ justifyContent: 'space-between', textAlign: 'left', padding: '7px 10px' }}
                  onClick={() => onFocusSpot(spot.lng, spot.lat)}
                >
                  <span>
                    <strong>{spot.name}</strong>
                    <br />
                    <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--ink-tertiary)' }}>
                      {spot.reason}
                    </span>
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-commercial)' }}>
                    {spot.score}分
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Monetization Architecture */}
          <div className="section-block">
            <h3 className="section-title">平台商业变现闭环设计</h3>
            {analysis.monetizationChannels.map((ch) => (
              <div key={ch.title} style={{ fontSize: 12, lineHeight: 1.45 }}>
                <strong>{ch.title}</strong>
                <div style={{ color: 'var(--ink-secondary)' }}>{ch.model}</div>
              </div>
            ))}
          </div>

          {/* Actions: Save & Export */}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              id="btn-save-commercial-report"
              type="button"
              className="btn-ghost"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={onSaveReport}
            >
              <CheckIcon size={14} /> {reportSavedFlag ? '已存档简报' : '保存洞察简报'}
            </button>
            <button
              id="btn-export-commercial-md"
              type="button"
              className="btn-commercial"
              style={{ flex: 1 }}
              onClick={handleDownloadMarkdown}
            >
              <DownloadIcon size={14} /> 导出简报 (.md)
            </button>
          </div>

          {savedReports.length > 0 && (
            <div className="section-block">
              <h3 className="section-title">历史选址档案 ({savedReports.length})</h3>
              {savedReports.slice(0, 4).map((rep) => (
                <div
                  key={rep.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <span>{rep.title}</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-commercial)' }}>
                    {rep.opportunityScore}分
                  </strong>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
