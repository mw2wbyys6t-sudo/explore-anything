import React, { useState } from 'react';
import type {
  CollectionRecord,
  DomainId,
  DomainMeta,
  FootprintRecord,
  IntentAnalysis,
  RadarDomainMetric,
  UnifiedPoi,
} from '../types';
import { BookmarkIcon, CheckIcon, RadarIcon, RouteIcon, SparklesIcon } from './Icons';

export type ExplorerTab = 'results' | 'radar' | 'blindbox' | 'footprints';

interface ExplorerPanelProps {
  activeTab: ExplorerTab;
  onChangeTab: (tab: ExplorerTab) => void;
  intent: IntentAnalysis | null;
  pois: UnifiedPoi[];
  domains: DomainMeta[];
  selectedDomain: DomainId | 'all';
  onSelectDomain: (d: DomainId | 'all') => void;
  selectedPoi: UnifiedPoi | null;
  onSelectPoi: (poi: UnifiedPoi) => void;
  onHoverPoi: (id: string | null) => void;
  onToggleTrail: (poi: UnifiedPoi) => void;
  trailIds: string[];
  onMarkFootprint: (poi: UnifiedPoi) => void;
  radar: RadarDomainMetric[];
  onExploreDomainBlindspot: (domainId: DomainId) => void;
  blindboxPick: UnifiedPoi | null;
  blindboxLoading: boolean;
  onDrawBlindbox: () => void;
  footprints: FootprintRecord[];
  illuminatedCount: number;
  totalDomains: number;
  collections: CollectionRecord[];
  onDeleteFootprint: (id: number) => void;
  onDeleteCollection: (id: number) => void;
  onLoadCollectionOnMap: (col: CollectionRecord) => void;
  loading: boolean;
}

export const ExplorerPanel: React.FC<ExplorerPanelProps> = ({
  activeTab,
  onChangeTab,
  intent,
  pois,
  domains,
  selectedDomain,
  onSelectDomain,
  selectedPoi,
  onSelectPoi,
  onHoverPoi,
  onToggleTrail,
  trailIds,
  onMarkFootprint,
  radar,
  onExploreDomainBlindspot,
  blindboxPick,
  blindboxLoading,
  onDrawBlindbox,
  footprints,
  illuminatedCount,
  totalDomains,
  collections,
  onDeleteFootprint,
  onDeleteCollection,
  onLoadCollectionOnMap,
  loading,
}) => {
  const [excludeSeen, setExcludeSeen] = useState(true);

  const visiblePois =
    selectedDomain === 'all' ? pois : pois.filter((p) => p.domain === selectedDomain);

  return (
    <>
      <div className="drawer-tabs" role="tablist" aria-label="探索模式导航">
        <button
          id="tab-explorer-results"
          type="button"
          role="tab"
          aria-selected={activeTab === 'results'}
          className={`drawer-tab ${activeTab === 'results' ? 'active' : ''}`}
          onClick={() => onChangeTab('results')}
        >
          发现结果 ({visiblePois.length})
        </button>
        <button
          id="tab-explorer-radar"
          type="button"
          role="tab"
          aria-selected={activeTab === 'radar'}
          className={`drawer-tab ${activeTab === 'radar' ? 'active' : ''}`}
          onClick={() => onChangeTab('radar')}
        >
          <RadarIcon size={14} /> 领域雷达
        </button>
        <button
          id="tab-explorer-blindbox"
          type="button"
          role="tab"
          aria-selected={activeTab === 'blindbox'}
          className={`drawer-tab ${activeTab === 'blindbox' ? 'active' : ''}`}
          onClick={() => onChangeTab('blindbox')}
        >
          <SparklesIcon size={14} /> 盲盒
        </button>
        <button
          id="tab-explorer-footprints"
          type="button"
          role="tab"
          aria-selected={activeTab === 'footprints'}
          className={`drawer-tab ${activeTab === 'footprints' ? 'active' : ''}`}
          onClick={() => onChangeTab('footprints')}
        >
          <BookmarkIcon size={14} /> 足迹 ({illuminatedCount}/{totalDomains})
        </button>
      </div>

      <div className="drawer-body">
        {activeTab === 'results' && (
          <>
            {intent && (
              <div className="intent-banner">
                <strong>{intent.usedLlm ? 'AI 空间智能拆解' : '空间意图引擎'}：</strong>
                {intent.explanation}
              </div>
            )}

            <div className="domain-filter-row" aria-label="领域筛选">
              <button
                id="filter-domain-all"
                type="button"
                className={`filter-pill ${selectedDomain === 'all' ? 'active' : ''}`}
                onClick={() => onSelectDomain('all')}
              >
                全部领域
              </button>
              {domains.map((d) => (
                <button
                  key={d.id}
                  id={`filter-domain-${d.id}`}
                  type="button"
                  className={`filter-pill ${selectedDomain === d.id ? 'active' : ''}`}
                  onClick={() => onSelectDomain(d.id)}
                >
                  {d.shortName}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="section-block" style={{ textAlign: 'center', color: 'var(--ink-secondary)' }}>
                正在扫描周边空间并计算发现评分…
              </div>
            ) : visiblePois.length === 0 ? (
              <div className="section-block" style={{ color: 'var(--ink-secondary)', fontSize: 13 }}>
                当前筛选领域在设定半径内暂无点位，可切换“全部领域”或扩大探索半径。
              </div>
            ) : (
              visiblePois.map((poi) => {
                const inTrail = trailIds.includes(poi.id);
                const isSelected = selectedPoi?.id === poi.id;
                return (
                  <article
                    key={poi.id}
                    className={`poi-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => onSelectPoi(poi)}
                    onMouseEnter={() => onHoverPoi(poi.id)}
                    onMouseLeave={() => onHoverPoi(null)}
                  >
                    <div className="poi-card-head">
                      <h3 className="poi-name">{poi.name}</h3>
                      <span
                        className={`score-badge ${poi.noveltyLevel === 'blindspot' ? 'blindspot' : ''}`}
                        title="综合探索发现分"
                      >
                        发现 {poi.discoveryScore}
                      </span>
                    </div>

                    <div className="poi-meta-row">
                      <span className={`novelty-tag ${poi.noveltyLevel}`}>
                        {poi.noveltyLevel === 'blindspot'
                          ? '未涉足盲区'
                          : poi.noveltyLevel === 'hidden_gem'
                            ? '小众独立'
                            : '热门基准'}
                      </span>
                      {poi.commercialBadge && (
                        <span className="partner-tag" title={poi.commercialBadge.highlight}>
                          {poi.commercialBadge.label}
                        </span>
                      )}
                      <span>★ {poi.rating.toFixed(1)}</span>
                      <span>{poi.cost ? `¥${poi.cost}/人` : '免费/无消费'}</span>
                      <span>{poi.estimatedMinutes} 分钟可达</span>
                    </div>

                    <p className="poi-reason">{poi.discoveryReason}</p>

                    {poi.tags.length > 0 && (
                      <div className="tag-list">
                        {poi.tags.map((t) => (
                          <span key={t} className="mini-tag">
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="poi-actions" onClick={(e) => e.stopPropagation()}>
                      <span style={{ fontSize: 11.5, color: 'var(--ink-tertiary)' }}>
                        {poi.businessArea || poi.adname}
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className={`btn-ghost ${poi.isExplored ? 'active' : ''}`}
                          onClick={() => onMarkFootprint(poi)}
                        >
                          <CheckIcon size={13} /> {poi.isExplored ? '已点亮' : '点亮足迹'}
                        </button>
                        <button
                          type="button"
                          className={`btn-ghost ${inTrail ? 'active' : ''}`}
                          onClick={() => onToggleTrail(poi)}
                        >
                          <RouteIcon size={13} /> {inTrail ? '已在动线' : '+ 动线'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </>
        )}

        {activeTab === 'radar' && (
          <>
            <div className="intent-banner">
              <strong>未知领域雷达：</strong>
              对比周边真实空间供给与你的历史探索足迹，自动浮现“尚未涉足但高品质供给充足”的盲区领域。
            </div>
            {radar.map((item) => (
              <div key={item.domain} className="radar-item">
                <div className="radar-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: item.color,
                      }}
                    />
                    <strong style={{ fontSize: 13.5 }}>{item.name}</strong>
                  </div>
                  <span
                    className={`novelty-tag ${
                      item.status === 'unexplored'
                        ? 'blindspot'
                        : item.status === 'emerging'
                          ? 'hidden_gem'
                          : 'popular'
                    }`}
                  >
                    {item.status === 'unexplored'
                      ? '未涉足盲区'
                      : item.status === 'emerging'
                        ? '初探中'
                        : '已熟悉'}
                  </span>
                </div>

                <div className="radar-bar-track">
                  <div
                    className="radar-bar-fill"
                    style={{ width: `${item.blindSpotScore}%`, background: item.color }}
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 12,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <span>
                    周边点位 {item.poiCount} · 均分 {item.avgRating || '--'} · 盲区潜能{' '}
                    <strong>{item.blindSpotScore}</strong>
                  </span>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => onExploreDomainBlindspot(item.domain)}
                  >
                    挖掘此领域
                  </button>
                </div>
              </div>
            ))}
          </>
        )}

        {activeTab === 'blindbox' && (
          <>
            <div className="section-block">
              <h3 className="section-title">随机探索盲盒 · 打破信息茧房</h3>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                系统会在你当前半径范围内过滤标准化连锁店，优先从你尚未涉足的领域中抽取高口碑独立地点。
              </p>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                <input
                  type="checkbox"
                  checked={excludeSeen}
                  onChange={(e) => setExcludeSeen(e.target.checked)}
                />
                自动避开已抽取或已探索过的重复点位
              </label>
              <button
                id="btn-draw-blindbox"
                type="button"
                className="btn-primary"
                disabled={blindboxLoading}
                onClick={onDrawBlindbox}
              >
                <SparklesIcon size={15} /> {blindboxLoading ? '正在感知周边空间…' : '开启一次未知探索'}
              </button>
            </div>

            {blindboxPick && (
              <div className="poi-card selected" onClick={() => onSelectPoi(blindboxPick)}>
                <div className="poi-card-head">
                  <h3 className="poi-name">{blindboxPick.name}</h3>
                  <span className="score-badge blindspot">惊喜度 {blindboxPick.discoveryScore}</span>
                </div>
                <div className="poi-meta-row">
                  <span className="novelty-tag blindspot">{blindboxPick.domainLabel}</span>
                  <span>★ {blindboxPick.rating.toFixed(1)}</span>
                  <span>约 {blindboxPick.estimatedMinutes} 分钟可达</span>
                </div>
                <p className="poi-reason">{blindboxPick.discoveryReason}</p>
                <div className="poi-actions" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className="btn-ghost" onClick={onDrawBlindbox}>
                    换一个盲盒
                  </button>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn-ghost" onClick={() => onMarkFootprint(blindboxPick)}>
                      点亮足迹
                    </button>
                    <button type="button" className="btn-primary" onClick={() => onToggleTrail(blindboxPick)}>
                      加入动线
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'footprints' && (
          <>
            <div className="section-block">
              <h3 className="section-title">
                <span>领域探索点亮进度</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--accent-jade)' }}>
                  {illuminatedCount} / {totalDomains}
                </span>
              </h3>
              <div className="radar-bar-track">
                <div
                  className="radar-bar-fill"
                  style={{
                    width: `${Math.round((illuminatedCount / Math.max(1, totalDomains)) * 100)}%`,
                    background: 'var(--accent-jade)',
                  }}
                />
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--ink-secondary)' }}>
                每点亮一个新领域，雷达会自动更新你的已知与盲区分布，持续拓展你的认知边界。
              </p>
            </div>

            <div className="section-block">
              <h3 className="section-title">已记录足迹 ({footprints.length})</h3>
              {footprints.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-tertiary)' }}>
                  还没有探索足迹，点击任意地点卡片的“点亮足迹”即可记录。
                </p>
              ) : (
                footprints.map((fp) => (
                  <div
                    key={fp.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 0',
                      borderBottom: '1px solid var(--border-subtle)',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{fp.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-tertiary)' }}>
                        {fp.city} {fp.adname} · {fp.note || fp.domain}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => onDeleteFootprint(fp.id)}
                    >
                      移除
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="section-block">
              <h3 className="section-title">已保存探索清单 & 商业线索 ({collections.length})</h3>
              {collections.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-tertiary)' }}>
                  将多个地点加入右下角“探索动线”并保存，即可沉淀为可复用的路线或商业考察包。
                </p>
              ) : (
                collections.map((col) => (
                  <div
                    key={col.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '7px 0',
                      borderBottom: '1px solid var(--border-subtle)',
                      gap: 8,
                    }}
                  >
                    <div style={{ cursor: 'pointer' }} onClick={() => onLoadCollectionOnMap(col)}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{col.title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-tertiary)' }}>
                        {col.city} · {col.items.length} 个点位 · {col.mode === 'commercial' ? '商业线索' : '探索动线'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => onDeleteCollection(col.id)}
                    >
                      删除
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
};
