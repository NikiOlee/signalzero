import React, { useEffect, useRef, useState } from 'react';
import { mountSignalZero, type ScreenId, type SignalZeroEngine } from './game/engine';
import { AudioSys } from './game/audio';
import {
  DEFAULT_SETTINGS,
  getSettings,
  updateSettings,
  type BloodLevel,
  type ControlMode,
  type GameSettings,
  type GraphicsQuality,
} from './game/settings';
import {
  AGE_GATE_BOUNDS,
  getStoredAge,
  lockPlayerAge,
  ownerResetAge,
  ownerSetAge,
  subscribeAgeGate,
} from './game/ageGate';
import {
  getBarracksUnit,
  getBarracksUnits,
  getInfantryRoles,
  getSelectedBarracksUnitId,
  resolveHistoricalEnemyUnit,
  type InfantryRoleId,
} from './game/infantry';
import { getLang, setLang, t } from './game/i18n';
import { GAME_VERSION } from './game/version';

type MenuModalId = null | 'settings' | 'rules' | 'controls' | 'about' | 'owner';

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SignalZeroEngine | null>(null);
  const ownerTapRef = useRef<{ count: number; last: number }>({ count: 0, last: 0 });
  const [screen, setScreen] = useState<ScreenId>('menu');
  const [modal, setModal] = useState<MenuModalId>(null);
  const [settings, setSettings] = useState<GameSettings>(() => getSettings());
  const [selectedRole, setSelectedRole] = useState<InfantryRoleId>('soldier');
  const [selectedUnitId, setSelectedUnitId] = useState<string>(() => getSelectedBarracksUnitId());
  const [playerAge, setPlayerAge] = useState<number | null>(() => getStoredAge());
  const [draftAge, setDraftAge] = useState<number>(18);
  const [ownerCode, setOwnerCode] = useState('');
  const [ownerAgeDraft, setOwnerAgeDraft] = useState<number>(18);
  const [ownerStatus, setOwnerStatus] = useState<{ kind: '' | 'err' | 'ok'; text: string }>({ kind: '', text: '' });
  const [, setTick] = useState(0);
  const [toast, setToast] = useState('');
  const [endData, setEndData] = useState({ won: true, kills: 0, aliveA: 0, aliveB: 0 });
  const [touchAimOn, setTouchAimOn] = useState(false);
  const [touchFireOn, setTouchFireOn] = useState(false);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyPointerIdRef = useRef<number | null>(null);
  const joyCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPointerIdRef = useRef<number | null>(null);
  const lookLastRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    return subscribeAgeGate((nextAge) => {
      setPlayerAge(nextAge);
      if (nextAge !== null) setOwnerAgeDraft(nextAge);
    });
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;
    const eng = mountSignalZero(mountRef.current, {
      onScreen: (s) => {
        setScreen(s);
        if (s !== 'menu' && s !== 'pause') setModal(null);
        if (s !== 'play') {
          setTouchAimOn(false);
          setTouchFireOn(false);
          setJoyKnob({ x: 0, y: 0 });
          joyPointerIdRef.current = null;
          lookPointerIdRef.current = null;
        }
      },
      onEnd: (won, kills, aliveA, aliveB) => setEndData({ won, kills, aliveA, aliveB }),
      onToast: (msg) => {
        setToast(msg);
        window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2400);
      },
    });
    engineRef.current = eng;
    return () => {
      eng.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        AudioSys.click();
        setModal(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [modal]);

  const applyPatch = (patch: Partial<GameSettings>) => {
    const next = updateSettings(patch);
    setSettings(next);
    engineRef.current?.applySettings(next);
  };

  const handleHoverTick = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.tick();
  };

  const toggleLang = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.click();
    const cur = getLang();
    setLang(cur === 'ru' ? 'en' : cur === 'en' ? 'sr' : 'ru');
    setTick((x) => x + 1);
    engineRef.current?.refreshLang();
  };

  const updateJoyFromClient = (clientX: number, clientY: number) => {
    const maxR = 44;
    const dx = clientX - joyCenterRef.current.x;
    const dy = clientY - joyCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(ang) * clamped : 0;
    setJoyKnob({ x: kx, y: ky });
    const nx = kx / maxR;
    const ny = ky / maxR;
    const fwd = -ny;
    const rgt = nx;
    const sprint = clamped / maxR > 0.85 && fwd > 0.4;
    engineRef.current?.setTouchMove(fwd, rgt, sprint);
  };

  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    AudioSys.init();
    AudioSys.resume();
    const rect = e.currentTarget.getBoundingClientRect();
    joyPointerIdRef.current = e.pointerId;
    joyCenterRef.current = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateJoyFromClient(e.clientX, e.clientY);
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoyFromClient(e.clientX, e.clientY);
  };

  const onJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerIdRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setTouchMove(0, 0, false);
  };

  const onLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== null) return;
    e.stopPropagation();
    AudioSys.init();
    AudioSys.resume();
    lookPointerIdRef.current = e.pointerId;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - lookLastRef.current.x;
    const dy = e.clientY - lookLastRef.current.y;
    lookLastRef.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addTouchLook(dx, dy);
  };

  const onLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    lookPointerIdRef.current = null;
  };

  const onTouchFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    AudioSys.init();
    AudioSys.resume();
    setTouchFireOn(true);
    engineRef.current?.setTouchFire(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onTouchFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setTouchFireOn(false);
    engineRef.current?.setTouchFire(false);
  };

  const onTouchAimToggle = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    AudioSys.click();
    setTouchAimOn((prev) => {
      const next = !prev;
      engineRef.current?.setTouchAim(next);
      return next;
    });
  };

  const toggleMusic = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.click();
    applyPatch({ musicEnabled: !settings.musicEnabled });
  };

  const openModal = (id: Exclude<MenuModalId, null>) => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.click();
    setModal(id);
  };

  const closeModal = () => {
    AudioSys.click();
    setModal(null);
  };

  const resetSettings = () => {
    AudioSys.click();
    applyPatch({ ...DEFAULT_SETTINGS });
  };

  const confirmAge = () => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.click();
    const clamped = Math.max(AGE_GATE_BOUNDS.min, Math.min(AGE_GATE_BOUNDS.max, Math.round(draftAge)));
    lockPlayerAge(clamped);
    setPlayerAge(getStoredAge());
  };

  const handleVersionTap = () => {
    const now = Date.now();
    if (now - ownerTapRef.current.last > 2500) {
      ownerTapRef.current = { count: 1, last: now };
      return;
    }
    const next = ownerTapRef.current.count + 1;
    ownerTapRef.current = { count: next, last: now };
    if (next >= 5) {
      ownerTapRef.current = { count: 0, last: 0 };
      setOwnerCode('');
      setOwnerStatus({ kind: '', text: '' });
      setOwnerAgeDraft(playerAge ?? 18);
      setModal('owner');
    }
  };

  const handleOwnerSetAge = async () => {
    const ok = await ownerSetAge(ownerAgeDraft, ownerCode);
    if (!ok) {
      setOwnerStatus({ kind: 'err', text: t('ownerError') });
      return;
    }
    setOwnerStatus({ kind: 'ok', text: t('ownerSaved') });
  };

  const handleOwnerResetAge = async () => {
    const ok = await ownerResetAge(ownerCode);
    if (!ok) {
      setOwnerStatus({ kind: 'err', text: t('ownerError') });
      return;
    }
    setOwnerStatus({ kind: 'ok', text: t('ownerResetDone') });
    setModal(null);
  };

  const bloodAllowed = playerAge !== null && playerAge >= AGE_GATE_BOUNDS.bloodMinAge;
  const barracksUnits = getBarracksUnits();
  const activeUnit = getBarracksUnit(selectedUnitId);
  const enemyMatch = resolveHistoricalEnemyUnit(activeUnit.id, 0);
  const infantryRoles = getInfantryRoles();

  const handleSelectUnit = (unitId: string) => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.click();
    setSelectedUnitId(unitId);
    engineRef.current?.selectUnit(unitId);
  };

  const handleSelectRole = (roleId: InfantryRoleId) => {
    AudioSys.init();
    AudioSys.resume();
    AudioSys.click();
    setSelectedRole(roleId);
    engineRef.current?.selectRole(roleId);
  };

  const handleDeploy = () => {
    engineRef.current?.selectRole(selectedRole);
    engineRef.current?.deploy();
  };

  return (
    <>
      <div ref={mountRef} className="canvas-host" />

      {screen === 'menu' && (
        <div className="wt-menu-layer">
          <div className="wt-vignette" aria-hidden="true" />

          <header className="menu-top-bar">
            <div className="menu-brand">
              <div className="menu-logo">{t('gameTitle')}</div>
              <div className="menu-mode-tag">{t('menuModeTag')}</div>
            </div>

            <div className="menu-center-deploy">
              <button
                type="button"
                className="btn-deploy-main"
                onMouseEnter={handleHoverTick}
                onClick={() => engineRef.current?.deploy()}
              >
                {t('btnPlay')}
              </button>
              <div className="menu-map-line">
                <span>{t('menuMapLabel')}</span>
                <b>{t('menuMapTrenches')}</b>
              </div>
            </div>

            <div className="menu-top-spacer" aria-hidden="true" />
          </header>

          <nav className="menu-rail-left" aria-label="Primary menu">
            <button
              type="button"
              className="rail-btn"
              onMouseEnter={handleHoverTick}
              onClick={() => engineRef.current?.openBarracks()}
            >
              <span className="rail-accent" />
              {t('btnBarracks')}
            </button>
            <button
              type="button"
              className="rail-btn"
              onMouseEnter={handleHoverTick}
              onClick={() => engineRef.current?.openRolePicker()}
            >
              <span className="rail-accent" />
              {t('btnRoleSelect')}
            </button>
            <button
              type="button"
              className="rail-btn"
              onMouseEnter={handleHoverTick}
              onClick={() => openModal('rules')}
            >
              <span className="rail-accent" />
              {t('btnRules')}
            </button>
            <button
              type="button"
              className="rail-btn"
              onMouseEnter={handleHoverTick}
              onClick={() => openModal('controls')}
            >
              <span className="rail-accent" />
              {t('btnControls')}
            </button>
          </nav>

          <nav className="menu-rail-right" aria-label="System menu">
            <button
              type="button"
              className="rail-btn right"
              onMouseEnter={handleHoverTick}
              onClick={() => openModal('settings')}
            >
              {t('btnSettings')}
              <span className="rail-accent" />
            </button>
            <button
              type="button"
              className="rail-btn right"
              onMouseEnter={handleHoverTick}
              onClick={toggleLang}
            >
              {t('btnLang')}
              <span className="rail-accent" />
            </button>
            <button
              type="button"
              className={`rail-btn right${settings.musicEnabled ? ' active' : ''}`}
              onMouseEnter={handleHoverTick}
              onClick={toggleMusic}
            >
              {settings.musicEnabled ? t('btnMusicOn') : t('btnMusicOff')}
              <span className="rail-accent" />
            </button>
            <button
              type="button"
              className="rail-btn right"
              onMouseEnter={handleHoverTick}
              onClick={() => openModal('about')}
            >
              {t('btnAbout')}
              <span className="rail-accent" />
            </button>
          </nav>

          <footer className="menu-bottom-bar">
            <div className="menu-bottom-hint">{t('menuBottomHint')}</div>
            <div className="menu-bottom-desc">{t('menuBottomDesc')}</div>
          </footer>
        </div>
      )}

      {modal === 'settings' && (
        <div className="role-overlay modal-top" onClick={closeModal}>
          <div className="tactical-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tm-head">
              <h2>{t('settingsTitle')}</h2>
              <p className="role-sub">{t('settingsSub')}</p>
            </div>

            <div className="settings-list">
              <label className="setting-row">
                <div className="setting-meta">
                  <span>{t('settingsMasterVol')}</span>
                  <b>{Math.round(settings.masterVolume * 100)}%</b>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.masterVolume}
                  onChange={(e) => applyPatch({ masterVolume: parseFloat(e.target.value) })}
                />
              </label>

              <label className="setting-row">
                <div className="setting-meta">
                  <span>{t('settingsMusicVol')}</span>
                  <b>{Math.round(settings.musicVolume * 100)}%</b>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.musicVolume}
                  onChange={(e) => applyPatch({ musicVolume: parseFloat(e.target.value) })}
                />
              </label>

              <label className="setting-row">
                <div className="setting-meta">
                  <span>{t('settingsSfxVol')}</span>
                  <b>{Math.round(settings.sfxVolume * 100)}%</b>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.sfxVolume}
                  onChange={(e) => applyPatch({ sfxVolume: parseFloat(e.target.value) })}
                />
              </label>

              <div className="setting-inline">
                <span>{t('settingsMusicToggle')}</span>
                <button
                  type="button"
                  className={`toggle-btn${settings.musicEnabled ? ' on' : ''}`}
                  onClick={toggleMusic}
                >
                  {settings.musicEnabled ? t('stateOn') : t('stateOff')}
                </button>
              </div>

              <label className="setting-row">
                <div className="setting-meta">
                  <span>{t('settingsMouseSens')}</span>
                  <b>{settings.mouseSensitivity.toFixed(2)}×</b>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  value={settings.mouseSensitivity}
                  onChange={(e) => applyPatch({ mouseSensitivity: parseFloat(e.target.value) })}
                />
              </label>

              <div className="setting-inline">
                <span>{t('settingsInvertY')}</span>
                <button
                  type="button"
                  className={`toggle-btn${settings.invertY ? ' on' : ''}`}
                  onClick={() => {
                    AudioSys.click();
                    applyPatch({ invertY: !settings.invertY });
                  }}
                >
                  {settings.invertY ? t('stateOn') : t('stateOff')}
                </button>
              </div>

              <div className="setting-inline">
                <span>{t('settingsQuality')}</span>
                <div className="seg-group">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`seg-btn${settings.graphicsQuality === q ? ' active' : ''}`}
                      onClick={() => {
                        AudioSys.click();
                        applyPatch({ graphicsQuality: q });
                      }}
                    >
                      {q === 'low' ? t('qualityLow') : q === 'medium' ? t('qualityMedium') : t('qualityHigh')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="setting-inline">
                <span>{t('settingsBlood')}</span>
                {bloodAllowed ? (
                  <div className="seg-group">
                    {(['off', 'low', 'medium', 'high'] as BloodLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        className={`seg-btn${settings.bloodLevel === lvl ? ' active' : ''}`}
                        onClick={() => {
                          AudioSys.click();
                          applyPatch({ bloodLevel: lvl });
                        }}
                      >
                        {lvl === 'off'
                          ? t('bloodOff')
                          : lvl === 'low'
                            ? t('bloodLow')
                            : lvl === 'medium'
                              ? t('bloodMedium')
                              : t('bloodHigh')}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="blood-locked-tag">{t('bloodAgeLocked')}</span>
                )}
              </div>
            </div>

            <div className="role-actions">
              <button type="button" className="btn ghost" onClick={resetSettings}>{t('btnReset')}</button>
              <button type="button" className="btn primary" onClick={closeModal}>{t('btnClose')}</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'rules' && (
        <div className="role-overlay modal-top" onClick={closeModal}>
          <div className="tactical-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('rulesTitle')}</h2>
            <div className="info-lines">
              <p>{t('rulesLine1')}</p>
              <p>{t('rulesLine2')}</p>
              <p>{t('rulesLine3')}</p>
              <p>{t('rulesLine4')}</p>
            </div>
            <div className="role-actions">
              <button type="button" className="btn primary" onClick={closeModal}>{t('btnClose')}</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'controls' && (
        <div className="role-overlay modal-top" onClick={closeModal}>
          <div className="tactical-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('controlsTitle')}</h2>
            <div className="setting-inline ctrl-mode-row">
              <span>{t('controlsModeLabel')}</span>
              <div className="seg-group">
                {(['pc', 'mobile'] as ControlMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`seg-btn${settings.controlMode === mode ? ' active' : ''}`}
                    onClick={() => {
                      AudioSys.click();
                      applyPatch({ controlMode: mode });
                    }}
                  >
                    {mode === 'pc' ? t('modePc') : t('modeMobile')}
                  </button>
                ))}
              </div>
            </div>
            {settings.controlMode === 'mobile' ? (
              <div className="ctrl-table">
                <div><span>{t('ctrlMobMove')}</span><kbd>{t('ctrlMobMoveVal')}</kbd></div>
                <div><span>{t('ctrlMobLook')}</span><kbd>{t('ctrlMobLookVal')}</kbd></div>
                <div><span>{t('ctrlMobFire')}</span><kbd>{t('ctrlMobFireVal')}</kbd></div>
                <div><span>{t('ctrlMobSlots')}</span><kbd>{t('ctrlMobSlotsVal')}</kbd></div>
                <div><span>{t('ctrlMobPause')}</span><kbd>{t('ctrlMobPauseVal')}</kbd></div>
              </div>
            ) : (
              <div className="ctrl-table">
                <div><span>{t('ctrlMove')}</span><kbd>{t('ctrlMoveVal')}</kbd></div>
                <div><span>{t('ctrlWeapons')}</span><kbd>{t('ctrlWeaponsVal')}</kbd></div>
                <div><span>{t('ctrlFire')}</span><kbd>{t('ctrlFireVal')}</kbd></div>
                <div><span>{t('ctrlPause')}</span><kbd>{t('ctrlPauseVal')}</kbd></div>
                <div><span>{t('ctrlCamera')}</span><kbd>{t('ctrlCameraVal')}</kbd></div>
              </div>
            )}
            <div className="role-actions">
              <button type="button" className="btn primary" onClick={closeModal}>{t('btnClose')}</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'about' && (
        <div className="role-overlay modal-top" onClick={closeModal}>
          <div className="tactical-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('aboutTitle')}</h2>
            <div className="info-lines">
              <p>{t('aboutLine1')}</p>
              <p>{t('aboutLine2')}</p>
              <p className="about-ver">{t('aboutLine3', { ver: GAME_VERSION })}</p>
            </div>
            <div className="role-actions">
              <button type="button" className="btn primary" onClick={closeModal}>{t('btnClose')}</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'owner' && (
        <div className="role-overlay modal-top" onClick={closeModal}>
          <div className="tactical-modal owner-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('ownerTitle')}</h2>
            <p className="role-sub">{t('ownerSub')}</p>
            <div className="settings-list">
              <label className="setting-row">
                <div className="setting-meta">
                  <span>{t('ownerCodePlaceholder').toUpperCase()}</span>
                </div>
                <input
                  type="password"
                  className="owner-input"
                  value={ownerCode}
                  placeholder={t('ownerCodePlaceholder')}
                  onChange={(e) => setOwnerCode(e.target.value)}
                />
              </label>
              <label className="setting-row">
                <div className="setting-meta">
                  <span>{t('ownerAgeLabel')}</span>
                  <b>{ownerAgeDraft}</b>
                </div>
                <input
                  type="number"
                  className="age-number-input"
                  min={AGE_GATE_BOUNDS.min}
                  max={AGE_GATE_BOUNDS.max}
                  value={ownerAgeDraft}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) setOwnerAgeDraft(Math.max(AGE_GATE_BOUNDS.min, Math.min(AGE_GATE_BOUNDS.max, n)));
                  }}
                />
              </label>
              {ownerStatus.text && (
                <div className={`owner-status ${ownerStatus.kind}`}>{ownerStatus.text}</div>
              )}
            </div>
            <div className="role-actions">
              <button type="button" className="btn danger" onClick={() => void handleOwnerResetAge()}>
                {t('ownerResetBtn')}
              </button>
              <button type="button" className="btn primary" onClick={() => void handleOwnerSetAge()}>
                {t('ownerApplyBtn')}
              </button>
              <button type="button" className="btn ghost" onClick={closeModal}>{t('btnClose')}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'barracks' && (
        <div className="barracks-overlay">
          <div className="barracks-head">
            <div>
              <h2>{t('barracksTitle')}</h2>
              <p>{t('barracksSub')}</p>
            </div>
            <div className="barracks-badge">{t('barracksSoldierCount')}: <b>30</b></div>
          </div>
          <div className="barracks-body">
            <div className="barracks-panel">
              <div className="sec-lbl">{t('barracksUnitsLabel')}</div>
              <div id="barracksUnitList" className="barracks-unit-list">
                {barracksUnits.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className={`barracks-unit-card${u.id === activeUnit.id ? ' selected' : ''}`}
                    onClick={() => handleSelectUnit(u.id)}
                  >
                    <strong>{t(u.nameKey)}</strong>
                    <span>{t(u.countryKey)} · {t(u.eraKey)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="barracks-panel right">
              <h3 id="barracksUnitTitle">{t(activeUnit.nameKey)}</h3>
              <p id="barracksUnitDesc">{t(activeUnit.descKey)}</p>
              <div className="sec-lbl">{t('barracksEnemyLabel')}</div>
              <div id="barracksEnemyMatch" className="enemy-tag">{t(enemyMatch.nameKey)}</div>
              <p className="hint-txt">{t('barracksHint')}</p>
            </div>
          </div>
          <div className="barracks-foot">
            <button type="button" className="btn danger wide" onClick={() => engineRef.current?.closeBarracks()}>
              {t('barracksExitBtn')}
            </button>
          </div>
        </div>
      )}

      {screen === 'role' && (
        <div className="role-overlay">
          <div className="role-panel">
            <h2>{t('infRolePickTitle')}</h2>
            <p className="role-sub">{t('infRolePickSub')}</p>
            <div id="infRoleGrid" className="inf-role-grid">
              {infantryRoles.map((r) => {
                const gear = [t(r.primaryNameKey), t('weaponPistol'), t('weaponKnife')];
                if (r.hasMedkit) gear.push(t('weaponMedkit'));
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`inf-role-card${selectedRole === r.id ? ' selected' : ''}`}
                    onClick={() => handleSelectRole(r.id)}
                  >
                    <div className="inf-rc-head">
                      <span className="inf-rc-name">{t(r.nameKey)}</span>
                      <span className="inf-rc-mag">{t('infRoleStatMag')}: {r.magSize}</span>
                    </div>
                    <div className="inf-rc-desc">{t(r.descKey)}</div>
                    <div className="inf-rc-stats">
                      <div className="inf-rc-stat">
                        <span>{t('infRoleStatArmor')}</span>
                        <div className="inf-rc-bar"><i style={{ width: `${r.uiArmor}%` }} /></div>
                      </div>
                      <div className="inf-rc-stat">
                        <span>{t('infRoleStatSpeed')}</span>
                        <div className="inf-rc-bar"><i style={{ width: `${r.uiSpeed}%` }} /></div>
                      </div>
                      <div className="inf-rc-stat">
                        <span>{t('infRoleStatFirepower')}</span>
                        <div className="inf-rc-bar"><i style={{ width: `${r.uiFirepower}%` }} /></div>
                      </div>
                    </div>
                    <div className="inf-rc-gear-lbl">{t('infRoleGearLabel')}</div>
                    <div className="inf-rc-gear">{gear.join(' · ')}</div>
                  </button>
                );
              })}
            </div>
            <div className="role-actions">
              <button type="button" className="btn" onClick={() => engineRef.current?.closeRolePicker()}>
                {t('infRolePickBack')}
              </button>
              <button type="button" className="btn primary" onClick={handleDeploy}>
                {t('infRolePickDeploy')}
              </button>
            </div>
          </div>
        </div>
      )}

      <div id="infantryHud" className={screen === 'play' ? '' : 'hidden'}>
        <span id="infHudAllyName" className="inf-ally">UK</span>
        <span className="inf-score"><b id="infHudAliveA">40</b> : <b id="infHudAliveB">40</b></span>
        <span id="infHudEnemyName" className="inf-enemy">GER</span>
      </div>

      <div id="soldierHud" className={screen === 'play' ? '' : 'hidden'}>
        <div className="sh-row">
          <span id="shRoleBadge">SOLDIER</span>
          <b id="shHpVal">100</b>
        </div>
        <div className="sh-bar"><div id="shHpFill" /></div>
        <div className="sh-stats">
          <span>{t('hudInfantryAmmo')} <b id="shAmmoVal">30 / 30</b></span>
          <span>{t('hudKills')} <b id="shKillsVal">0</b></span>
        </div>
        <div className="sh-weapons">
          <span id="shSlotPrimary" className="sh-slot active">1</span>
          <span id="shSlotPistol" className="sh-slot">2</span>
          <span id="shSlotKnife" className="sh-slot">3</span>
          <span id="shSlotMedkit" className="sh-slot hidden">E</span>
        </div>
        <div className="sh-hint">{t('hudInfantryControls')}</div>
      </div>

      {screen === 'play' && settings.controlMode === 'mobile' && (
        <div id="mobileControls" aria-label="Touch controls">
          <div
            className="touch-look-zone"
            onPointerDown={onLookDown}
            onPointerMove={onLookMove}
            onPointerUp={onLookUp}
            onPointerCancel={onLookUp}
          />
          <button
            type="button"
            className="touch-pause-btn"
            aria-label="Pause"
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.pause();
            }}
          >
            II
          </button>
          <div
            className="touch-joystick"
            onPointerDown={onJoyDown}
            onPointerMove={onJoyMove}
            onPointerUp={onJoyUp}
            onPointerCancel={onJoyUp}
          >
            <div
              className="touch-joy-knob"
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
            />
          </div>
          <div className="touch-actions" onPointerDown={(e) => e.stopPropagation()}>
            <div className="touch-slots">
              <button
                type="button"
                className="touch-chip"
                onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.touchSelectSlot('primary'); }}
              >
                1
              </button>
              <button
                type="button"
                className="touch-chip"
                onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.touchSelectSlot('pistol'); }}
              >
                2
              </button>
              <button
                type="button"
                className="touch-chip"
                onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.touchSelectSlot('knife'); }}
              >
                3
              </button>
              <button
                type="button"
                className="touch-chip"
                onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.touchHeal(); }}
              >
                E
              </button>
              <button
                type="button"
                className="touch-chip"
                onPointerDown={(e) => { e.stopPropagation(); engineRef.current?.touchReload(); }}
              >
                R
              </button>
            </div>
            <div className="touch-btn-row">
              <button
                type="button"
                className={`touch-btn aim${touchAimOn ? ' active' : ''}`}
                onPointerDown={onTouchAimToggle}
              >
                {t('touchAim')}
              </button>
              <button
                type="button"
                className={`touch-btn fire${touchFireOn ? ' active' : ''}`}
                onPointerDown={onTouchFireDown}
                onPointerUp={onTouchFireUp}
                onPointerCancel={onTouchFireUp}
              >
                {t('touchFire')}
              </button>
            </div>
          </div>
        </div>
      )}

      <div id="fpCrosshair" className="hidden" aria-hidden="true" />

      <div id="infantrySniperScope" className="hidden" aria-hidden="true">
        <div className="sniper-cross-h" />
        <div className="sniper-cross-v" />
        <div className="sniper-dot" />
      </div>

      <div id="tabletNoSignal" className="hidden" aria-hidden="true">
        <canvas id="tabletStaticCanvas" width={320} height={180} />
        <div className="tablet-ns-bars" />
        <div className="tablet-ns-box">
          <div className="tablet-ns-text">NO SIGNAL</div>
        </div>
      </div>
      <div id="tabletFade" className="hidden" aria-hidden="true" />

      {toast && <div className="toast">{toast}</div>}

      {screen === 'pause' && !modal && (
        <div className="role-overlay">
          <div className="small-modal">
            <h2>{t('pauseTitle')}</h2>
            <div className="modal-actions">
              <button type="button" className="btn primary" onClick={() => engineRef.current?.resume()}>{t('btnResume')}</button>
              <button type="button" className="btn" onClick={() => openModal('settings')}>{t('btnSettings')}</button>
              <button type="button" className="btn" onClick={() => engineRef.current?.toMenu()}>{t('btnMenu')}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'end' && (
        <div className="role-overlay">
          <div className="small-modal">
            <h2 className={endData.won ? 'win' : 'lose'}>{endData.won ? t('matchVictory') : t('matchDefeat')}</h2>
            <p className="role-sub">{endData.won ? t('matchEndSubWin') : t('matchEndSubLose')}</p>
            <div className="end-stats">
              <div><span>{t('statRemaining')}</span><b>{endData.aliveA} : {endData.aliveB}</b></div>
              <div><span>{t('statKills')}</span><b>{endData.kills}</b></div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn primary" onClick={() => engineRef.current?.openRolePicker()}>{t('btnReplay')}</button>
              <button type="button" className="btn" onClick={() => engineRef.current?.toMenu()}>{t('btnMenu')}</button>
            </div>
          </div>
        </div>
      )}

      {playerAge === null && (
        <div className="age-gate-overlay">
          <div className="tactical-modal age-gate-modal">
            <h2>{t('ageGateTitle')}</h2>
            <p className="role-sub">{t('ageGateSub')}</p>
            <div className="age-picker-box">
              <div className="setting-meta">
                <span>{t('ageGateLabel')}</span>
                <b className="age-val-badge">{draftAge}</b>
              </div>
              <div className="age-slider-wrap">
                <input
                  type="range"
                  min={AGE_GATE_BOUNDS.min}
                  max={AGE_GATE_BOUNDS.max}
                  value={draftAge}
                  onChange={(e) => setDraftAge(parseInt(e.target.value, 10))}
                />
                <input
                  type="number"
                  className="age-number-input"
                  min={AGE_GATE_BOUNDS.min}
                  max={AGE_GATE_BOUNDS.max}
                  value={draftAge}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) setDraftAge(Math.max(AGE_GATE_BOUNDS.min, Math.min(AGE_GATE_BOUNDS.max, n)));
                  }}
                />
              </div>
              <p className="age-no-effect-note">{t('ageGateHint')}</p>
            </div>
            <div className="role-actions">
              <button type="button" className="btn primary wide" onClick={confirmAge}>
                {t('ageGateConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="version-tag" onClick={handleVersionTap}>{t('versionLabel', { ver: GAME_VERSION })}</div>
    </>
  );
}

export default App;
