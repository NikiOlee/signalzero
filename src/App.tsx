import React, { useEffect, useRef, useState } from 'react';
import { mountSignalZero, type ScreenId, type SignalZeroEngine } from './game/engine';
import { getLang, setLang, t } from './game/i18n';
import { GAME_VERSION } from './game/version';
import trenchesPreview from './assets/images/map_trenches_ww2.jpg';

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SignalZeroEngine | null>(null);
  const [screen, setScreen] = useState<ScreenId>('menu');
  const [, setTick] = useState(0);
  const [toast, setToast] = useState('');
  const [endData, setEndData] = useState({ won: true, kills: 0, aliveA: 0, aliveB: 0 });

  useEffect(() => {
    if (!mountRef.current) return;
    const eng = mountSignalZero(mountRef.current, {
      onScreen: (s) => setScreen(s),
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

  const toggleLang = () => {
    setLang(getLang() === 'ru' ? 'en' : 'ru');
    setTick((x) => x + 1);
    engineRef.current?.refreshLang();
  };

  return (
    <>
      <div ref={mountRef} className="canvas-host" />

      {screen === 'menu' && (
        <div className="menu-overlay" style={{ backgroundImage: `linear-gradient(rgba(16,18,21,0.78), rgba(16,18,21,0.9)), url(${trenchesPreview})` }}>
          <div className="menu-card">
            <h1 className="menu-title">{t('gameTitle')}</h1>
            <p className="menu-sub">{t('gameSub')}</p>
            <div className="menu-actions">
              <button type="button" className="btn primary" onClick={() => engineRef.current?.openRolePicker()}>
                {t('btnPlay')}
              </button>
              <button type="button" className="btn" onClick={() => engineRef.current?.openBarracks()}>
                {t('btnBarracks')}
              </button>
              <button type="button" className="btn ghost" onClick={toggleLang}>
                {t('btnLang')}
              </button>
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
