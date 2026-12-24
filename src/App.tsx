import React, { useEffect, useRef, useState } from 'react';
import { mountSignalZero, type ScreenId, type SignalZeroEngine } from './game/engine';
import { AudioSys } from './game/audio';
import {
  DEFAULT_SETTINGS,
  getSettings,
  updateSettings,
  type GameSettings,
  type GraphicsQuality,
} from './game/settings';
import { getLang, setLang, t } from './game/i18n';
import { GAME_VERSION } from './game/version';

type MenuModalId = null | 'settings' | 'rules' | 'controls' | 'about';

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SignalZeroEngine | null>(null);
  const [screen, setScreen] = useState<ScreenId>('menu');
  const [modal, setModal] = useState<MenuModalId>(null);
  const [settings, setSettings] = useState<GameSettings>(() => getSettings());
  const [, setTick] = useState(0);
  const [toast, setToast] = useState('');
  const [endData, setEndData] = useState({ won: true, kills: 0, aliveA: 0, aliveB: 0 });

  useEffect(() => {
    if (!mountRef.current) return;
    const eng = mountSignalZero(mountRef.current, {
      onScreen: (s) => {
        setScreen(s);
        if (s !== 'menu' && s !== 'pause') setModal(null);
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
    setLang(getLang() === 'ru' ? 'en' : 'ru');
    setTick((x) => x + 1);
    engineRef.current?.refreshLang();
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
        <div className="role-overlay" onClick={closeModal}>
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
            </div>

            <div className="role-actions">
              <button type="button" className="btn ghost" onClick={resetSettings}>{t('btnReset')}</button>
              <button type="button" className="btn primary" onClick={closeModal}>{t('btnClose')}</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'rules' && (
        <div className="role-overlay" onClick={closeModal}>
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
        <div className="role-overlay" onClick={closeModal}>
          <div className="tactical-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('controlsTitle')}</h2>
            <div className="ctrl-table">
              <div><span>{t('ctrlMove')}</span><kbd>{t('ctrlMoveVal')}</kbd></div>
              <div><span>{t('ctrlWeapons')}</span><kbd>{t('ctrlWeaponsVal')}</kbd></div>
              <div><span>{t('ctrlFire')}</span><kbd>{t('ctrlFireVal')}</kbd></div>
              <div><span>{t('ctrlPause')}</span><kbd>{t('ctrlPauseVal')}</kbd></div>
              <div><span>{t('ctrlCamera')}</span><kbd>{t('ctrlCameraVal')}</kbd></div>
            </div>
            <div className="role-actions">
              <button type="button" className="btn primary" onClick={closeModal}>{t('btnClose')}</button>
            </div>
          </div>
        </div>
      )}

      {modal === 'about' && (
        <div className="role-overlay" onClick={closeModal}>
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
              <div id="barracksUnitList" className="barracks-unit-list" />
            </div>
            <div className="barracks-panel right">
              <h3 id="barracksUnitTitle" />
              <p id="barracksUnitDesc" />
              <div className="sec-lbl">{t('barracksEnemyLabel')}</div>
              <div id="barracksEnemyMatch" className="enemy-tag" />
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
            <div id="infRoleGrid" className="inf-role-grid" />
            <div className="role-actions">
              <button type="button" className="btn" onClick={() => engineRef.current?.closeRolePicker()}>
                {t('infRolePickBack')}
              </button>
              <button type="button" className="btn primary" onClick={() => engineRef.current?.deploy()}>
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

      {screen === 'pause' && (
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

      <div className="version-tag">{t('versionLabel', { ver: GAME_VERSION })}</div>
    </>
  );
}

export default App;
