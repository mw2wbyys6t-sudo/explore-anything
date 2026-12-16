import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api/client';
import { v1Api } from './api/v1';
import { AnimeAvatar } from './components/AnimeAvatar';
import { ApiKeyModal } from './components/ApiKeyModal';
import { AvatarStudioPage } from './components/AvatarStudioPage';
import { CityMateHeader, type CityMateRoute } from './components/CityMateHeader';
import { CommercialPanel } from './components/CommercialPanel';
import { DiscoverHome } from './components/DiscoverHome';
import { ExplorerPanel, type ExplorerTab } from './components/ExplorerPanel';
import {
  BriefcaseIcon,
  CompassIcon,
  KeyIcon,
  LocateIcon,
  LogoutIcon,
  PolygonIcon,
  RadarIcon,
  UserIcon,
} from './components/Icons';
import { LoginPage } from './components/LoginPage';
import { MapStage } from './components/MapStage';
import { MomentsPage } from './components/MomentsPage';
import { PartnersPage } from './components/PartnersPage';
import { PoiDetailDrawer } from './components/PoiDetailDrawer';
import {
  AdminDashboardPage,
  MerchantWorkspacePage,
  ProfilePage,
} from './components/ProfileMerchantAdminPages';
import {
  ActivityDetailModal,
  CreateActivityModal,
  MessagesModal,
  NotificationsModal,
} from './components/SocialModals';
import { TrailDock } from './components/TrailDock';
import { TripsAgentPage } from './components/TripsAgentPage';
import type {
  ActivityRecord,
  CityPreset,
  CityVectorFeature,
  CollectionRecord,
  CommercialAnalysisResult,
  CommercialReportRecord,
  DomainId,
  DomainMeta,
  FootprintRecord,
  IntentAnalysis,
  PublicMapUser,
  RadarDomainMetric,
  RoutePlanResult,
  RuntimeConfigInfo,
  UnifiedPoi,
  UserFullProfile,
  UserProfile,
} from './types';

const EXPLORER_PROMPTS = [
  '安静看书写代码的独立咖啡',
  '挖掘未涉足的冷门艺术手作',
  '傍晚散步绿道与本地风味',
  '武林路周边适合开咖啡店吗',
];

const COMMERCIAL_PROMPTS = [
  '武林路适合开咖啡店吗',
  '手作买手店机会缺口',
  '夜间餐酒Bistro饱和度',
  '文创自习空间选址洞察',
];

export function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [fullUser, setFullUser] = useState<UserFullProfile | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [viewStage, setViewStage] = useState<'login' | 'workspace'>('login');
  const [citymateRoute, setCitymateRoute] = useState<CityMateRoute>('discover');
  const [exploreMapMode, setExploreMapMode] = useState<'explore' | 'social' | 'data'>('explore');
  const [mapActivities, setMapActivities] = useState<ActivityRecord[]>([]);
  const [mapUsers, setMapUsers] = useState<PublicMapUser[]>([]);
  const [unreadNotifs, setUnreadNotifs] = useState<number>(0);
  const [agentPromptLaunch, setAgentPromptLaunch] = useState<string | undefined>(undefined);
  const [activityModalId, setActivityModalId] = useState<number | null>(null);
  const [createActivityOpen, setCreateActivityOpen] = useState<boolean>(false);
  const [messagesOpen, setMessagesOpen] = useState<boolean>(false);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);

  const [config, setConfig] = useState<RuntimeConfigInfo | null>(null);
  const [cities, setCities] = useState<CityPreset[]>([]);
  const [domains, setDomains] = useState<DomainMeta[]>([]);
  const [activeCity, setActiveCity] = useState<string>('杭州');
  const [vector, setVector] = useState<CityVectorFeature | null>(null);

  const [mode, setMode] = useState<'explorer' | 'commercial'>('explorer');
  const [explorerTab, setExplorerTab] = useState<ExplorerTab>('results');
  const [drawerCollapsed, setDrawerCollapsed] = useState(false);

  const [query, setQuery] = useState<string>('');
  const [tips, setTips] = useState<
    Array<{ id: string; name: string; district: string; address: string; location: string }>
  >([]);
  const [showTips, setShowTips] = useState(false);

  const [center, setCenter] = useState<{ lng: number; lat: number }>({ lng: 120.1614, lat: 30.2646 });
  const [radius, setRadius] = useState<number>(2500);
  const [selectedDomain, setSelectedDomain] = useState<DomainId | 'all'>('all');
  const [travelMode, setTravelMode] = useState<'walking' | 'bicycling' | 'driving'>('walking');

  const [intent, setIntent] = useState<IntentAnalysis | null>(null);
  const [pois, setPois] = useState<UnifiedPoi[]>([]);
  const [radar, setRadar] = useState<RadarDomainMetric[]>([]);
  const [commercial, setCommercial] = useState<CommercialAnalysisResult | null>(null);
  const [commercialCategory, setCommercialCategory] = useState<string>('精品咖啡与茶饮');

  const [selectedPoi, setSelectedPoi] = useState<UnifiedPoi | null>(null);
  const [poiWeather, setPoiWeather] = useState<{
    city: string;
    weather: string;
    temperature: string;
    winddirection: string;
    windpower: string;
  } | null>(null);
  const [poiAmapUri, setPoiAmapUri] = useState<string>('https://ditu.amap.com');
  const [hoveredPoiId, setHoveredPoiId] = useState<string | null>(null);

  const [trailStops, setTrailStops] = useState<UnifiedPoi[]>([]);
  const [routePlan, setRoutePlan] = useState<RoutePlanResult | null>(null);
  const [planningRoute, setPlanningRoute] = useState(false);

  const [blindboxPick, setBlindboxPick] = useState<UnifiedPoi | null>(null);
  const [blindboxSeenIds, setBlindboxSeenIds] = useState<string[]>([]);
  const [blindboxLoading, setBlindboxLoading] = useState(false);

  const [footprints, setFootprints] = useState<FootprintRecord[]>([]);
  const [illuminatedCount, setIlluminatedCount] = useState<number>(0);
  const [totalDomains, setTotalDomains] = useState<number>(8);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [savedReports, setSavedReports] = useState<CommercialReportRecord[]>([]);
  const [reportSavedFlag, setReportSavedFlag] = useState(false);

  const [showHeatmap, setShowHeatmap] = useState(false);
  const [drawingPolygon, setDrawingPolygon] = useState(false);
  const [polygonPoints, setPolygonPoints] = useState<Array<[number, number]>>([]);

  const [loading, setLoading] = useState(false);
  const [commercialLoading, setCommercialLoading] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [areaLabel, setAreaLabel] = useState<string>('武林商圈');

  const toastTimer = useRef<number | null>(null);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const requireLogin = useCallback(() => {
    if (currentUser) return true;
    notify('请先登录 CityMate 账号后体验完整互动功能');
    setViewStage('login');
    return false;
  }, [currentUser, notify]);

  const refreshCityMateContext = useCallback(async (cityName: string, hasUser: boolean) => {
    try {
      const [actRes, userRes] = await Promise.all([
        v1Api.listActivities({ city: cityName }),
        v1Api.getMapUsers(cityName),
      ]);
      setMapActivities(actRes.activities);
      setMapUsers(userRes.users);
      if (hasUser) {
        const [meRes, notifRes] = await Promise.all([v1Api.getMe(), v1Api.listNotifications()]);
        setFullUser(meRes.user);
        setUnreadNotifs(notifRes.notifications.filter((n) => !n.isRead).length);
      } else {
        setFullUser(null);
        setUnreadNotifs(0);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (viewStage === 'workspace') {
      void refreshCityMateContext(activeCity, Boolean(currentUser));
    }
  }, [viewStage, activeCity, currentUser, refreshCityMateContext]);

  const refreshFootprintsAndLists = useCallback(async () => {
    const [fpRes, colRes, repRes] = await Promise.all([
      api.getFootprints(),
      api.getCollections(),
      api.getReports(),
    ]);
    setFootprints(fpRes.footprints);
    setIlluminatedCount(fpRes.illuminatedCount);
    setTotalDomains(fpRes.totalDomains);
    setCollections(colRes.collections);
    setSavedReports(repRes.reports);
  }, []);

  const initializeWorkspace = useCallback(
    async (targetCity: string, targetMode: 'explorer' | 'commercial') => {
      setLoading(true);
      setActiveCity(targetCity);
      setMode(targetMode);
      setSelectedPoi(null);
      setTrailStops([]);
      setRoutePlan(null);
      try {
        const vecRes = await api.getVectorMap(targetCity);
        setVector(vecRes.vector);
        setCenter(vecRes.city.center);
        setAreaLabel(vecRes.city.hotDistricts[0]?.name || `${targetCity}核心区`);
        await refreshFootprintsAndLists();

        if (targetMode === 'commercial') {
          const commRes = await api.analyzeCommercial({
            city: targetCity,
            center: vecRes.city.center,
            radius: 2500,
            categoryQuery: '精品咖啡与茶饮',
          });
          setCommercial(commRes);
          setPois(commRes.topCompetitors);
        } else {
          const searchRes = await api.exploreSearch({
            query: '',
            city: targetCity,
            center: vecRes.city.center,
            radius: 2500,
            mode: 'explorer',
          });
          setIntent(searchRes.intent);
          setPois(searchRes.pois);
          setRadar(searchRes.radar);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : '加载空间工作台失败');
      } finally {
        setLoading(false);
      }
    },
    [notify, refreshFootprintsAndLists]
  );

  const runSearch = useCallback(
    async (opts?: {
      query?: string;
      city?: string;
      center?: { lng: number; lat: number };
      radius?: number;
      polygon?: Array<[number, number]>;
      domain?: DomainId | 'all';
      mode?: 'explorer' | 'commercial';
    }) => {
      setLoading(true);
      try {
        const targetCity = opts?.city ?? activeCity;
        const targetCenter = opts?.center ?? center;
        const targetRadius = opts?.radius ?? radius;
        const targetQuery = opts?.query ?? query;
        const targetMode = opts?.mode ?? mode;

        const res = await api.exploreSearch({
          query: targetQuery,
          city: targetCity,
          center: targetCenter,
          radius: targetRadius,
          polygon: opts?.polygon ?? (polygonPoints.length >= 3 ? polygonPoints : undefined),
          domain: opts?.domain ?? selectedDomain,
          mode: targetMode,
          travelMode,
        });

        setIntent(res.intent);
        setPois(res.pois);
        setRadar(res.radar);
        if (res.intent.mode === 'commercial') {
          setMode('commercial');
          if (res.commercial) {
            setCommercial(res.commercial);
            setReportSavedFlag(false);
          }
        }
        if (res.pois.length > 0 && !selectedPoi) {
          setSelectedPoi(null);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : '检索失败');
      } finally {
        setLoading(false);
      }
    },
    [activeCity, center, mode, notify, polygonPoints, query, radius, selectedDomain, selectedPoi, travelMode]
  );

  const runCommercial = useCallback(
    async (catOverride?: string, centerOverride?: { lng: number; lat: number }) => {
      setCommercialLoading(true);
      setReportSavedFlag(false);
      try {
        const res = await api.analyzeCommercial({
          city: activeCity,
          center: centerOverride ?? center,
          radius,
          categoryQuery: catOverride ?? commercialCategory,
          polygon: polygonPoints.length >= 3 ? polygonPoints : undefined,
        });
        setCommercial(res);
        setPois(res.topCompetitors);
      } catch (err) {
        notify(err instanceof Error ? err.message : '商业分析失败');
      } finally {
        setCommercialLoading(false);
      }
    },
    [activeCity, center, commercialCategory, notify, polygonPoints, radius]
  );

  // Initial Boot: load lightweight config + cities + session check
  useEffect(() => {
    let mounted = true;
    async function boot() {
      try {
        const hasToken = Boolean(getStoredToken());
        const [cfg, cityRes, meRes] = await Promise.all([
          api.getConfig(),
          api.getCities(),
          hasToken ? api.authMe() : Promise.resolve({ authenticated: false, user: null }),
        ]);
        if (!mounted) return;
        setConfig(cfg);
        setCities(cityRes.cities);
        setDomains(cityRes.domains);

        const forceLoginRoute = window.location.pathname === '/login';
        if (meRes.authenticated && meRes.user && !forceLoginRoute) {
          setCurrentUser(meRes.user);
          setViewStage('workspace');
          await initializeWorkspace(
            meRes.user.defaultCity || '杭州',
            meRes.user.role === 'commercial' ? 'commercial' : 'explorer'
          );
        } else {
          if (hasToken && !meRes.authenticated) {
            setStoredToken(null);
          }
          setCurrentUser(meRes.user);
          setViewStage('login');
        }
      } catch (err) {
        if (mounted) notify(err instanceof Error ? err.message : '初始化加载失败');
      } finally {
        if (mounted) setAuthChecking(false);
      }
    }
    boot();
    return () => {
      mounted = false;
    };
  }, [initializeWorkspace, notify]);

  // Input tips debounce
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.getTips(trimmed, activeCity);
        setTips(res.tips);
      } catch {
        setTips([]);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [activeCity, query]);

  const handleCityChange = async (newCityName: string) => {
    setActiveCity(newCityName);
    setSelectedPoi(null);
    setPolygonPoints([]);
    setDrawingPolygon(false);
    setRoutePlan(null);
    try {
      const vecRes = await api.getVectorMap(newCityName);
      setVector(vecRes.vector);
      setCenter(vecRes.city.center);
      setAreaLabel(vecRes.city.hotDistricts[0]?.name || `${newCityName}核心区`);
      if (mode === 'commercial') {
        await runCommercial(commercialCategory, vecRes.city.center);
      } else {
        await runSearch({ city: newCityName, center: vecRes.city.center, polygon: undefined });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : '切换城市失败');
    }
  };

  const handleSelectPoi = async (poi: UnifiedPoi) => {
    setSelectedPoi(poi);
    try {
      const detail = await api.getPoiDetail(poi.id, center.lng, center.lat, activeCity);
      setSelectedPoi(detail.poi);
      setPoiWeather(detail.weather);
      setPoiAmapUri(detail.amapUri);
    } catch {
      setPoiWeather(null);
    }
  };

  const handleMapClickCenter = async (lng: number, lat: number) => {
    const nextCenter = { lng, lat };
    setCenter(nextCenter);
    try {
      const regeo = await api.regeo(lng, lat, activeCity);
      setAreaLabel(regeo.businessArea || regeo.district || `${activeCity}探索点`);
      notify(`已切换中心至：${regeo.businessArea || regeo.district}`);
    } catch {
      // ignore
    }
    if (mode === 'commercial') {
      await runCommercial(commercialCategory, nextCenter);
    } else {
      await runSearch({ center: nextCenter });
    }
  };

  const handleToggleTrail = (poi: UnifiedPoi) => {
    setRoutePlan(null);
    setTrailStops((prev) => {
      const exists = prev.some((p) => p.id === poi.id);
      if (exists) {
        return prev.filter((p) => p.id !== poi.id);
      }
      if (prev.length >= 6) {
        notify('探索动线最多串联 6 个点位');
        return prev;
      }
      return [...prev, poi];
    });
  };

  const handlePlanRoute = async () => {
    if (trailStops.length < 2) return;
    setPlanningRoute(true);
    try {
      const plan = await api.planRoute({
        stops: trailStops.map((s) => ({ id: s.id, name: s.name, lng: s.lng, lat: s.lat })),
        mode: travelMode,
      });
      setRoutePlan(plan);
      notify(`路线已规划：${(plan.totalDistance / 1000).toFixed(2)} km · ${plan.totalMinutes} 分钟`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '路径规划失败');
    } finally {
      setPlanningRoute(false);
    }
  };

  const handleSaveCollection = async () => {
    if (trailStops.length === 0) return;
    const title = `${activeCity} ${mode === 'commercial' ? '商业考察动线' : '未知探索路线'} · ${trailStops.length}站`;
    try {
      await api.createCollection({
        title,
        mode,
        city: activeCity,
        items: trailStops.map((s) => ({
          poiId: s.id,
          name: s.name,
          lng: s.lng,
          lat: s.lat,
          domain: s.domainLabel,
          cost: s.cost,
          rating: s.rating,
          address: s.address,
        })),
        summary: routePlan
          ? `${routePlan.mode} 总距离 ${(routePlan.totalDistance / 1000).toFixed(2)} km，预计 ${routePlan.totalMinutes} 分钟`
          : '探索清单',
      });
      await refreshFootprintsAndLists();
      notify(`已保存「${title}」到足迹与清单`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存清单失败');
    }
  };

  const handleMarkFootprint = async (poi: UnifiedPoi) => {
    try {
      await api.addFootprint({
        poiId: poi.id,
        name: poi.name,
        domain: poi.domain,
        typecode: poi.typecode,
        city: poi.city || activeCity,
        adname: poi.adname,
        lng: poi.lng,
        lat: poi.lat,
        status: 'visited',
        note: poi.tags.slice(0, 2).join(' · '),
      });
      setPois((prev) => prev.map((p) => (p.id === poi.id ? { ...p, isExplored: true } : p)));
      if (selectedPoi?.id === poi.id) {
        setSelectedPoi({ ...selectedPoi, isExplored: true });
      }
      await refreshFootprintsAndLists();
      const refreshedRadar = await api.scanRadar({ city: activeCity, center, radius });
      setRadar(refreshedRadar.metrics);
      notify(`已点亮足迹：${poi.name}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '点亮足迹失败');
    }
  };

  const handleDrawBlindbox = async () => {
    setBlindboxLoading(true);
    try {
      const res = await api.drawBlindbox({
        city: activeCity,
        center,
        radius,
        travelMode,
        excludeIds: blindboxSeenIds,
      });
      if (res.picked) {
        setBlindboxPick(res.picked);
        setBlindboxSeenIds((prev) => [...prev, res.picked!.id]);
        handleSelectPoi(res.picked);
      } else {
        notify('当前半径内没有更多可抽取的点位');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : '抽取盲盒失败');
    } finally {
      setBlindboxLoading(false);
    }
  };

  const handleSaveCommercialReport = async () => {
    if (!commercial) return;
    try {
      const { markdownReport, ...metrics } = commercial;
      await api.saveReport({
        title: `${commercial.districtLabel} · ${commercial.targetCategory}`,
        city: commercial.city,
        center: commercial.center,
        radius: commercial.radius,
        category: commercial.targetCategory,
        opportunityScore: commercial.opportunityScore,
        metrics,
        markdown: markdownReport,
      });
      await refreshFootprintsAndLists();
      setReportSavedFlag(true);
      notify('商业选址洞察简报已存档');
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存报告失败');
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowTips(false);
    if (mode === 'commercial' && query.trim()) {
      setCommercialCategory(query.trim());
      runCommercial(query.trim());
    } else {
      setExplorerTab('results');
      runSearch({ query });
    }
  };

  const handleQuickPrompt = (promptText: string) => {
    setQuery(promptText);
    setShowTips(false);
    const looksCommercial = /开店|选址|商业|饱和|机会|客单价/.test(promptText);
    if (looksCommercial) {
      setMode('commercial');
      setCommercialCategory(promptText);
      runSearch({ query: promptText, mode: 'commercial' });
    } else {
      setMode('explorer');
      setExplorerTab('results');
      runSearch({ query: promptText, mode: 'explorer' });
    }
  };

  const handleLocateBrowser = () => {
    if (!navigator.geolocation) {
      notify('当前浏览器不支持地理定位，可直接点击地图调整中心');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleMapClickCenter(
          Number(pos.coords.longitude.toFixed(6)),
          Number(pos.coords.latitude.toFixed(6))
        );
      },
      () => notify('未获取到浏览器定位授权，已保持当前城市探索中心')
    );
  };

  const handleLogout = async () => {
    try {
      await api.authLogout();
    } catch {
      // ignore network error on logout
    }
    setStoredToken(null);
    setCurrentUser(null);
    setFullUser(null);
    setViewStage('login');
    window.history.replaceState(null, '', '/login');
    notify('已退出登录');
  };

  const activeCityPreset = useMemo(
    () => cities.find((c) => c.name === activeCity) || cities[0],
    [activeCity, cities]
  );

  const trailIds = useMemo(() => trailStops.map((s) => s.id), [trailStops]);
  const promptSuggestions = mode === 'commercial' ? COMMERCIAL_PROMPTS : EXPLORER_PROMPTS;

  if (authChecking) {
    return <div style={{ width: '100vw', height: '100dvh', background: 'var(--bg-canvas)' }} />;
  }

  if (viewStage === 'login') {
    return (
      <LoginPage
        config={config}
        cities={cities}
        onAuthenticated={async (user, message) => {
          setCurrentUser(user);
          setViewStage('workspace');
          setCitymateRoute('discover');
          window.history.replaceState(null, '', '/');
          notify(message);
          await initializeWorkspace(user.defaultCity || '杭州', user.role === 'commercial' ? 'commercial' : 'explorer');
        }}
        onContinueAsGuest={async () => {
          setCurrentUser(null);
          setViewStage('workspace');
          setCitymateRoute('discover');
          window.history.replaceState(null, '', '/');
          notify('当前为访客浏览模式，登录后可永久保存专属足迹与选址报告');
          await initializeWorkspace('杭州', 'explorer');
        }}
      />
    );
  }

  return (
    <div className="cm-app">
      <CityMateHeader
        route={citymateRoute}
        onNavigate={(r) => setCitymateRoute(r)}
        city={activeCity}
        onCityChange={(c) => handleCityChange(c)}
        user={fullUser}
        unreadNotifs={unreadNotifs}
        onOpenMessages={() => {
          setActiveConvId(null);
          setMessagesOpen(true);
        }}
        onOpenNotifications={() => setNotificationsOpen(true)}
        onOpenLogin={() => setViewStage('login')}
        onLogout={handleLogout}
      />

      {citymateRoute === 'discover' && (
        <DiscoverHome
          city={activeCity}
          onCityChange={(c) => handleCityChange(c)}
          onNavigate={(r) => setCitymateRoute(r)}
          onLaunchAgentPrompt={(p, targetCity) => {
            if (targetCity !== activeCity) void handleCityChange(targetCity);
            setAgentPromptLaunch(p);
            setCitymateRoute('trips');
          }}
          onJoinActivity={(id) => setActivityModalId(id)}
        />
      )}

      {citymateRoute === 'partners' && (
        <PartnersPage
          city={activeCity}
          requireLogin={requireLogin}
          onOpenChat={(convId) => {
            setActiveConvId(convId ?? null);
            setMessagesOpen(true);
          }}
        />
      )}

      {citymateRoute === 'trips' && (
        <TripsAgentPage
          city={activeCity}
          initialPrompt={agentPromptLaunch}
          onConsumePrompt={() => setAgentPromptLaunch(undefined)}
          requireLogin={requireLogin}
          onJoinActivity={(id) => setActivityModalId(id)}
        />
      )}

      {citymateRoute === 'moments' && (
        <MomentsPage city={activeCity} requireLogin={requireLogin} />
      )}

      {citymateRoute === 'avatar' && fullUser && (
        <AvatarStudioPage
          initialConfig={fullUser.avatarConfig}
          onSaved={(cfg) => {
            setFullUser({ ...fullUser, avatarConfig: cfg });
            void refreshCityMateContext(activeCity, true);
          }}
        />
      )}

      {citymateRoute === 'profile' && fullUser && (
        <ProfilePage
          user={fullUser}
          onUserUpdated={(u) => setFullUser(u)}
          onNavigate={(r) => setCitymateRoute(r)}
        />
      )}

      {citymateRoute === 'merchant' && <MerchantWorkspacePage />}

      {citymateRoute === 'admin' && <AdminDashboardPage />}

      {citymateRoute === 'explore' && (
        <div className="cm-explore-shell">
          <div className="cm-mode-bar" role="tablist" aria-label="地图模式切换">
            <button
              type="button"
              className={`cm-mode-btn ${exploreMapMode === 'explore' ? 'active' : ''}`}
              onClick={() => {
                setExploreMapMode('explore');
                setMode('explorer');
                setShowHeatmap(false);
              }}
            >
              探索模式 (POI)
            </button>
            <button
              type="button"
              className={`cm-mode-btn ${exploreMapMode === 'social' ? 'active' : ''}`}
              onClick={() => {
                setExploreMapMode('social');
                setShowHeatmap(false);
              }}
            >
              社交模式 (活动/Avatar)
            </button>
            <button
              type="button"
              className={`cm-mode-btn ${exploreMapMode === 'data' ? 'active' : ''}`}
              onClick={() => {
                setExploreMapMode('data');
                setMode('commercial');
                setShowHeatmap(true);
                void runCommercial();
              }}
            >
              数据模式 (热度/商业)
            </button>
          </div>

          {exploreMapMode === 'social' && (
            <aside className="cm-social-overlay-panel" aria-label="地图社交与活动面板">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong style={{ fontSize: 14.5 }}>{activeCity} 实时活动与同频伙伴</strong>
                <button
                  type="button"
                  className="cm-btn-primary"
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  onClick={() => {
                    if (requireLogin()) setCreateActivityOpen(true);
                  }}
                >
                  + 发起活动
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                {mapActivities.map((act) => (
                  <div
                    key={act.id}
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      background: '#f8fafc',
                      border: '1px solid rgba(15,23,42,0.08)',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setCenter({ lng: act.lng, lat: act.lat });
                      setActivityModalId(act.id);
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="cm-tag blue">{act.category}</span>
                      <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 600 }}>
                        {act.memberCount}/{act.capacity}人
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 13, marginTop: 4 }}>{act.title}</div>
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                      {act.placeName} · {act.startTime}
                    </div>
                  </div>
                ))}
              </div>
              <strong style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>公开城市形象（模糊区域）</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {mapUsers.map((u) => (
                  <div
                    key={u.userId}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 6, borderRadius: 10, background: '#f8fafc', cursor: 'pointer' }}
                    onClick={() => setCenter({ lng: u.lng, lat: u.lat })}
                  >
                    <AnimeAvatar config={u.avatarConfig} size={34} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700 }}>{u.nickname}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{u.interests.slice(0, 3).join(' · ')}</div>
                    </div>
                  </div>
                ))}
              </div>
            </aside>
          )}

          <div className="app-shell" style={{ height: '100%' }}>
      {/* Full-viewport Interactive Map Canvas */}
      <main className="map-backdrop" aria-label="地图交互画布">
        <MapStage
          config={config}
          center={center}
          radius={radius}
          vector={vector}
          pois={pois}
          domains={domains}
          selectedPoi={selectedPoi}
          hoveredPoiId={hoveredPoiId}
          trailIds={trailIds}
          routePlan={routePlan}
          commercial={commercial}
          mode={mode}
          showHeatmap={showHeatmap}
          drawingPolygon={drawingPolygon}
          polygonPoints={polygonPoints}
          onAddPolygonPoint={(pt) => setPolygonPoints((prev) => [...prev, pt])}
          onSelectPoi={handleSelectPoi}
          onHoverPoi={setHoveredPoiId}
          onMapClickCenter={handleMapClickCenter}
          onSwitchToDemoFallback={() => {
            setConfig((prev) => (prev ? { ...prev, amapJsConfigured: false, amapJsKey: '' } : prev));
            notify('高德 JS API 加载受限，已自动切换至内置高清矢量地图');
          }}
        />
      </main>

      {/* Top Floating Command Bar */}
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <CompassIcon size={18} />
          </div>
          <div>
            <h1 className="brand-title">千舆觅境 · Explore Anything</h1>
            <div className="brand-subtitle">高德空间探索 & 商业选址洞察</div>
          </div>
        </div>

        <nav className="mode-switch" aria-label="双引擎模式切换">
          <button
            id="btn-mode-explorer"
            type="button"
            className={`mode-btn ${mode === 'explorer' ? 'active-explorer' : ''}`}
            onClick={() => {
              setMode('explorer');
              setDrawerCollapsed(false);
              runSearch({ mode: 'explorer' });
            }}
          >
            <RadarIcon size={15} /> 探索未知
          </button>
          <button
            id="btn-mode-commercial"
            type="button"
            className={`mode-btn ${mode === 'commercial' ? 'active-commercial' : ''}`}
            onClick={() => {
              setMode('commercial');
              setDrawerCollapsed(false);
              runCommercial();
            }}
          >
            <BriefcaseIcon size={15} /> 商业洞察
          </button>
        </nav>

        <form className="search-group" onSubmit={handleSearchSubmit}>
          <select
            id="select-city"
            aria-label="选择城市"
            className="city-select"
            value={activeCity}
            onChange={(e) => handleCityChange(e.target.value)}
          >
            {cities.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="search-input-wrap">
            <input
              id="input-explore-query"
              type="text"
              className="search-input"
              value={query}
              onFocus={() => setShowTips(true)}
              onBlur={() => setTimeout(() => setShowTips(false), 180)}
              onChange={(e) => {
                const val = e.target.value;
                setQuery(val);
                if (!val.trim()) setTips([]);
              }}
              placeholder={
                mode === 'commercial'
                  ? '输入商业问题或赛道，如：武林路周边适合开咖啡店吗'
                  : '用自然语言探索：安静看书、未涉足的冷门领域、夜晚散步…'
              }
            />
            <button
              id="btn-submit-search"
              type="submit"
              className={`search-submit-btn ${mode === 'commercial' ? 'commercial' : ''}`}
            >
              {mode === 'commercial' ? '商业测算' : '挖掘探索'}
            </button>

            {showTips && tips.length > 0 && (
              <div className="tips-dropdown">
                {tips.map((t) => (
                  <button
                    key={`${t.id}-${t.name}`}
                    type="button"
                    className="tip-item"
                    onMouseDown={() => {
                      setQuery(t.name);
                      setShowTips(false);
                      if (t.location.includes(',')) {
                        const [lngStr, latStr] = t.location.split(',');
                        const lng = Number(lngStr);
                        const lat = Number(latStr);
                        if (Number.isFinite(lng) && Number.isFinite(lat)) {
                          setCenter({ lng, lat });
                          runSearch({ query: t.name, center: { lng, lat } });
                          return;
                        }
                      }
                      runSearch({ query: t.name });
                    }}
                  >
                    <span>{t.name}</span>
                    <span className="tip-sub">{t.district}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>

        <div className="top-actions">
          <button
            id="btn-open-api-config"
            type="button"
            className="engine-status-btn"
            onClick={() => setKeyModalOpen(true)}
            title="配置高德开放平台 Key 与大模型 API"
          >
            <span className={`status-indicator ${config?.mode === 'live' ? 'live' : ''}`} />
            <KeyIcon size={14} />
            {config?.mode === 'live' ? '高德实时服务' : '演示空间引擎'}
          </button>

          {currentUser ? (
            <div className="user-account-pill" title={`${currentUser.displayName} (${currentUser.email})`}>
              <span
                className={`user-avatar-circle ${currentUser.role === 'commercial' ? 'commercial' : ''}`}
              >
                {currentUser.displayName.slice(0, 1)}
              </span>
              <span className="user-pill-name">{currentUser.displayName}</span>
              <button
                id="btn-logout"
                type="button"
                className="user-logout-btn"
                onClick={handleLogout}
                title="退出当前账号并返回登录页"
              >
                <LogoutIcon size={13} /> 退出
              </button>
            </div>
          ) : (
            <button
              id="btn-go-login"
              type="button"
              className="engine-status-btn"
              onClick={() => {
                setViewStage('login');
                window.history.replaceState(null, '', '/login');
              }}
            >
              <UserIcon size={14} /> 登录账号
            </button>
          )}
        </div>
      </header>

      {/* Quick Scene Prompt Chips */}
      <div className="prompt-strip" aria-label="快捷探索场景">
        {activeCityPreset?.hotDistricts.map((hd) => (
          <button
            key={hd.name}
            type="button"
            className="prompt-chip"
            onClick={() => {
              setCenter({ lng: hd.lng, lat: hd.lat });
              setAreaLabel(hd.name);
              if (mode === 'commercial') {
                runCommercial(commercialCategory, { lng: hd.lng, lat: hd.lat });
              } else {
                runSearch({ center: { lng: hd.lng, lat: hd.lat } });
              }
            }}
            title={hd.focus}
          >
            📍 {hd.name}
          </button>
        ))}
        {promptSuggestions.map((txt) => (
          <button
            key={txt}
            type="button"
            className="prompt-chip"
            onClick={() => handleQuickPrompt(txt)}
          >
            {txt}
          </button>
        ))}
      </div>

      {/* Main Workspace Overlay */}
      <div className="workspace-overlay">
        {/* Left Discovery / Commercial Drawer */}
        <aside className={`left-drawer ${drawerCollapsed ? 'collapsed' : ''}`} aria-label="探索与商业面板">
          {drawerCollapsed ? (
            <button
              id="btn-expand-drawer"
              type="button"
              className="btn-ghost"
              style={{ margin: 8 }}
              onClick={() => setDrawerCollapsed(false)}
            >
              展开{mode === 'commercial' ? '商业洞察' : '探索发现'}面板 ({pois.length})
            </button>
          ) : mode === 'explorer' ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px 0', background: 'var(--bg-muted)' }}>
                <span style={{ fontSize: 11.5, color: 'var(--ink-tertiary)' }}>
                  当前中心：{areaLabel} · 半径 {(radius / 1000).toFixed(1)}km
                </span>
                <button
                  id="btn-collapse-drawer"
                  type="button"
                  className="drawer-collapse-btn"
                  style={{ marginBottom: 0 }}
                  onClick={() => setDrawerCollapsed(true)}
                  title="收起面板"
                >
                  ‹
                </button>
              </div>
              <ExplorerPanel
                activeTab={explorerTab}
                onChangeTab={setExplorerTab}
                intent={intent}
                pois={pois}
                domains={domains}
                selectedDomain={selectedDomain}
                onSelectDomain={(d) => {
                  setSelectedDomain(d);
                  runSearch({ domain: d });
                }}
                selectedPoi={selectedPoi}
                onSelectPoi={handleSelectPoi}
                onHoverPoi={setHoveredPoiId}
                onToggleTrail={handleToggleTrail}
                trailIds={trailIds}
                onMarkFootprint={handleMarkFootprint}
                radar={radar}
                onExploreDomainBlindspot={(domainId) => {
                  setSelectedDomain(domainId);
                  setExplorerTab('results');
                  runSearch({ domain: domainId, query: '' });
                }}
                blindboxPick={blindboxPick}
                blindboxLoading={blindboxLoading}
                onDrawBlindbox={handleDrawBlindbox}
                footprints={footprints}
                illuminatedCount={illuminatedCount}
                totalDomains={totalDomains}
                collections={collections}
                onDeleteFootprint={async (id) => {
                  await api.deleteFootprint(id);
                  await refreshFootprintsAndLists();
                }}
                onDeleteCollection={async (id) => {
                  await api.deleteCollection(id);
                  await refreshFootprintsAndLists();
                }}
                onLoadCollectionOnMap={(col) => {
                  const mapped: UnifiedPoi[] = col.items.map((it) => ({
                    id: it.poiId,
                    name: it.name,
                    lng: it.lng,
                    lat: it.lat,
                    address: it.address,
                    city: col.city,
                    adname: '',
                    businessArea: '',
                    type: it.domain,
                    typecode: '',
                    domain: 'craft_heritage',
                    domainLabel: it.domain,
                    rating: it.rating,
                    cost: it.cost,
                    opentime: '营业时间待确认',
                    tel: '',
                    tags: [],
                    photos: [],
                    distanceMeters: 0,
                    estimatedMinutes: 5,
                    discoveryScore: 88,
                    discoveryReason: col.summary || '来自已保存的探索清单',
                    noveltyLevel: 'hidden_gem',
                    isExplored: true,
                    isChain: false,
                    source: 'demo',
                  }));
                  setTrailStops(mapped);
                  setPois(mapped);
                  setExplorerTab('results');
                  notify(`已加载清单「${col.title}」`);
                }}
                loading={loading}
              />
            </>
          ) : (
            <>
              <div className="drawer-tabs" style={{ justifyContent: 'space-between', paddingBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent-commercial)' }}>
                  商业机会与选址评估 · {areaLabel}
                </span>
                <button
                  id="btn-collapse-commercial-drawer"
                  type="button"
                  className="drawer-collapse-btn"
                  style={{ marginBottom: 0 }}
                  onClick={() => setDrawerCollapsed(true)}
                  title="收起面板"
                >
                  ‹
                </button>
              </div>
              <CommercialPanel
                analysis={commercial}
                categoryQuery={commercialCategory}
                onChangeCategoryQuery={setCommercialCategory}
                onRunAnalysis={(cat) => runCommercial(cat)}
                onFocusSpot={(lng, lat) => {
                  setCenter({ lng, lat });
                  notify('已定位到推荐落位点位');
                }}
                onSaveReport={handleSaveCommercialReport}
                savedReports={savedReports}
                loading={commercialLoading}
                reportSavedFlag={reportSavedFlag}
              />
            </>
          )}
        </aside>

        {/* Right Stage: Map Controls + POI Detail + Trail Dock */}
        <div className="right-stage">
          <div className="map-controls-bar" aria-label="空间圈选与图层工具">
            <select
              id="select-radius"
              aria-label="探索半径"
              className="control-select"
              value={radius}
              onChange={(e) => {
                const nextR = Number(e.target.value);
                setRadius(nextR);
                if (mode === 'commercial') {
                  api
                    .analyzeCommercial({
                      city: activeCity,
                      center,
                      radius: nextR,
                      categoryQuery: commercialCategory,
                    })
                    .then((res) => {
                      setCommercial(res);
                      setPois(res.topCompetitors);
                    });
                } else {
                  runSearch({ radius: nextR });
                }
              }}
            >
              <option value={1000}>半径 1.0 km</option>
              <option value={2500}>半径 2.5 km</option>
              <option value={5000}>半径 5.0 km</option>
              <option value={10000}>半径 10 km</option>
            </select>

            <button
              id="btn-toggle-polygon"
              type="button"
              className={`btn-ghost ${drawingPolygon ? 'active' : ''}`}
              style={{ padding: '5px 9px' }}
              onClick={() => {
                if (drawingPolygon) {
                  setDrawingPolygon(false);
                  if (polygonPoints.length >= 3) {
                    runSearch({ polygon: polygonPoints });
                    notify(`已按手绘 ${polygonPoints.length} 边形区域完成挖掘`);
                  }
                } else {
                  setPolygonPoints([]);
                  setDrawingPolygon(true);
                  notify('请在地图上连续点击至少 3 个点，再点一次完成圈选');
                }
              }}
            >
              <PolygonIcon size={14} />{' '}
              {drawingPolygon
                ? polygonPoints.length >= 3
                  ? `完成圈选 (${polygonPoints.length}点)`
                  : '点击地图打点…'
                : '多边形圈选'}
            </button>

            {polygonPoints.length > 0 && !drawingPolygon && (
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '5px 8px' }}
                onClick={() => {
                  setPolygonPoints([]);
                  runSearch({ polygon: undefined });
                }}
              >
                清除圈选
              </button>
            )}

            <button
              id="btn-toggle-heatmap"
              type="button"
              className={`btn-ghost ${showHeatmap ? 'active' : ''}`}
              style={{ padding: '5px 9px' }}
              onClick={() => setShowHeatmap((v) => !v)}
            >
              密度光晕
            </button>

            <button
              id="btn-locate-me"
              type="button"
              className="btn-ghost"
              style={{ padding: '5px 9px' }}
              onClick={handleLocateBrowser}
              title="定位当前坐标"
            >
              <LocateIcon size={14} /> 定位
            </button>
          </div>

          <div className="right-panels-stack">
            {selectedPoi && (
              <PoiDetailDrawer
                poi={selectedPoi}
                weather={poiWeather}
                amapUri={poiAmapUri}
                inTrail={trailIds.includes(selectedPoi.id)}
                onClose={() => setSelectedPoi(null)}
                onToggleTrail={handleToggleTrail}
                onMarkFootprint={handleMarkFootprint}
                onAnalyzeCommercialHere={(poi) => {
                  setMode('commercial');
                  setDrawerCollapsed(false);
                  setCenter({ lng: poi.lng, lat: poi.lat });
                  setAreaLabel(poi.businessArea || poi.name);
                  runCommercial(commercialCategory, { lng: poi.lng, lat: poi.lat });
                }}
              />
            )}

            <TrailDock
              stops={trailStops}
              travelMode={travelMode}
              onChangeTravelMode={(m) => {
                setTravelMode(m);
                setRoutePlan(null);
              }}
              routePlan={routePlan}
              planning={planningRoute}
              onRemoveStop={(id) => {
                setRoutePlan(null);
                setTrailStops((prev) => prev.filter((p) => p.id !== id));
              }}
              onClearStops={() => {
                setRoutePlan(null);
                setTrailStops([]);
              }}
              onPlanRoute={handlePlanRoute}
              onSaveCollection={handleSaveCollection}
            />
          </div>
        </div>
      </div>

          <ApiKeyModal
            open={keyModalOpen}
            config={config}
            onClose={() => setKeyModalOpen(false)}
            onSaveConfig={async (payload) => {
              const updated = await api.updateRuntimeConfig(payload);
              setConfig(updated);
              if (mode === 'commercial') {
                await runCommercial();
              } else {
                await runSearch();
              }
              notify(updated.message);
            }}
          />
          </div>
        </div>
      )}

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: 58,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100,
            background: '#141A21',
            color: '#FFFFFF',
            padding: '8px 16px',
            borderRadius: 999,
            fontSize: 12.5,
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
          }}
        >
          {toast}
        </div>
      )}

      <ActivityDetailModal
        activityId={activityModalId}
        onClose={() => setActivityModalId(null)}
        onChanged={() => void refreshCityMateContext(activeCity, Boolean(currentUser))}
        requireLogin={requireLogin}
      />

      <CreateActivityModal
        open={createActivityOpen}
        city={activeCity}
        center={center}
        onClose={() => setCreateActivityOpen(false)}
        onCreated={() => {
          notify('活动已发布到城市探索地图');
          void refreshCityMateContext(activeCity, Boolean(currentUser));
        }}
      />

      <MessagesModal
        open={messagesOpen}
        initialConvId={activeConvId}
        onClose={() => setMessagesOpen(false)}
      />

      <NotificationsModal
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onReadAll={() => setUnreadNotifs(0)}
      />
    </div>
  );
}

export default App;
