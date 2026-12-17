import { locked, text, mutationName, blessingName, deathText } from './run-rules.js';
import { Weapon } from './weapons.js';
/**
 * @module ui
 * @description All DOM-side glue — HUD, menus, settings panel, achievement
 * gallery, level-up overlay. Intentionally decoupled from the render loop so
 * UI state mutations always funnel through these helpers (easier to audit,
 * easier to swap renderers later).
 *
 * Dependencies: `./data.js`, `./config.js`, `./i18n.js`.
 *
 * Exports:
 *   - class UI               cached element references + render helpers
 *   - totalAchievements()    convenience for tests / badges
 */

import { ACHIEVEMENTS, PASSIVES, STARTING_MODES, SYNERGIES, WEAPONS } from './data.js';
import { drawHero, drawFoe, bossColors } from './portraits.js';
import { weaponPreview } from './upgrade-preview.js';
import { HudInfo } from './hud-info.js';
import { CONFIG } from './config.js';
import { t, setLocale, availableLocales } from './i18n.js';
import { getStage, listStages } from './stages.js';
import { buildShareText, dailyStreakSummary, loadDailyHistory } from './daily.js';
import {
    DEFAULT_KEYMAP,
    KEYMAP_ACTIONS,
    bindKey,
    cloneKeymap,
    detectConflicts,
    keyLabel,
    normaliseKey
} from './keymap.js';

export class UI {
    constructor(game) {
        this.game = game;
        this.els = {};
        this._cache();
    }

    _cache() {
        const ids = [
            'hp',
            'maxHp',
            'hpBar',
            'level',
            'expBar',
            'time',
            'kills',
            'weaponIcons',
            'startScreen',
            'gameOver',
            'finalTime',
            'finalKills',
            'finalLevel',
            'levelUpMenu',
            'upgradeOptions',
            'upgradeHint',
            'pauseMenu',
            'settingsMenu',
            'fpsCounter',
            'bossBanner',
            'highScore',
            'passiveIcons',
            'achievementToasts',
            'highScoreList',
            'waveLabel',
            'achievementsScreen',
            'leaderboardScreen',
            'stagePickerScreen',
            'streakScreen',
            'helpScreen',
            'howToPlayScreen',
            'btnStageChip',
            'buildModePicker',
            'endlessHud',
            'bossHud',
            'bossHudName',
            'bossHudFill'
        ];
        for (const id of ids) this.els[id] = document.getElementById(id);
        // iter-20: harden ARIA on the dynamic overlay hosts. The static
        // overlays in index.html (`startScreen`, `levelUpMenu`, `pauseMenu`,
        // `gameOver`) already declare role+aria-modal at the markup level;
        // these are the dynamically-populated dialogs that share the same
        // `.overlay` class and need the same announcement contract for
        // assistive tech to pick them up consistently.
        for (const id of [
            'achievementsScreen',
            'leaderboardScreen',
            'stagePickerScreen',
            'streakScreen',
            'helpScreen',
            'howToPlayScreen',
            'settingsMenu'
        ]) {
            const el = this.els[id];
            if (!el || typeof el.setAttribute !== 'function') continue;
            // Some test stubs don't implement hasAttribute — fall back to
            // unconditional set in that case, which is still idempotent.
            const hasAttr = typeof el.hasAttribute === 'function';
            if (!hasAttr || !el.hasAttribute('role')) el.setAttribute('role', 'dialog');
            if (!hasAttr || !el.hasAttribute('aria-modal')) el.setAttribute('aria-modal', 'true');
        }
    }

    /**
     * Full-screen leaderboard dialog. Renders both regular + speedrun runs in
     * separate scrollable sections, with export/import for sharing. This is
     * the main-menu entry point; the game-over summary still shows a compact
     * top-10 list inside the run recap.
     */
    /**
     * Render the stage picker overlay. Each stage card shows the icon, name
     * and tagline; the active one gets the `active` class so users see what
     * they've selected. Selecting a card persists via the supplied callback
     * and closes the dialog.
     */
    showStagePicker(currentId, onPick) {
        const m = this.els.stagePickerScreen;
        if (!m) return;
        const stages = listStages();
        m.innerHTML = `
            <div class="overlay-card stage-picker-card">
                <h2>${t('chooseStage')}</h2>
                <div class="stage-grid">
                    ${stages
                        .map(
                            (s) => `
                            <button class="stage-card ${s.id === currentId ? 'active' : ''}" data-stage="${s.id}">
                                <div class="stage-icon">${s.icon}</div>
                                <div class="stage-name">${t(`stage_${s.id}_name`) || s.name}</div>
                                <div class="stage-desc">${t(`stage_${s.id}_desc`) || s.description}</div>
                            </button>`
                        )
                        .join('')}
                </div>
                <div class="btn-row">
                    <button id="stageClose" class="btn primary">${t('close')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        const close = () => {
            m.style.display = 'none';
        };
        m.querySelector('#stageClose')?.addEventListener('click', close);
        m.querySelectorAll('.stage-card').forEach((btn) =>
            btn.addEventListener('click', () => {
                const id = btn.dataset.stage;
                onPick && onPick(id);
                close();
            })
        );
    }

    hideStagePicker() {
        if (this.els.stagePickerScreen) this.els.stagePickerScreen.style.display = 'none';
    }

    /**
     * Refresh the stage chip rendered inside the main-menu Stage button so the
     * player can see at a glance which map a "Start Run" press would launch.
     * Cheap to call repeatedly — just innerText + className updates.
     */
    updateStageChip(stageId) {
        if (!this.els.btnStageChip) return;
        const s = getStage(stageId);
        // The chip carries the stage icon + name; we keep it short so the
        // button stays one line at the default font size.
        this.els.btnStageChip.textContent = `${s.icon} ${t(`stage_${s.id}_name`) || s.name}`;
        this.els.btnStageChip.dataset.stage = s.id;
    }

    /**
     * Render the daily-streak overlay: a 14-day calendar showing which days
     * the player has logged a daily run, plus current and best streak chips.
     * Read-only (no callbacks beyond close); the daily run itself starts via
     * the regular Daily Challenge button.
     */
    showStreak(onClose) {
        const m = this.els.streakScreen;
        if (!m) return;
        const summary = dailyStreakSummary(loadDailyHistory());
        // Render the 14 cells oldest -> newest so the row reads left-to-right
        // like a calendar; reverse the summary array (which is newest-first).
        const cells = summary.days.slice().reverse();
        const cellHtml = cells
            .map((d) => {
                const cls = d.played
                    ? d.won
                        ? 'streak-cell won'
                        : 'streak-cell played'
                    : 'streak-cell missed';
                const tip = d.played
                    ? `${d.date} · ${Math.floor(d.timeSurvived / 60)}:${String(Math.floor(d.timeSurvived % 60)).padStart(2, '0')} · ${d.kills} ${t('streakKills')}`
                    : `${d.date} — ${t('streakNoRun')}`;
                const day = d.date.slice(8);
                return `<div class="${cls}" title="${tip}" aria-label="${tip}">${day}</div>`;
            })
            .join('');
        const empty =
            summary.current === 0 && summary.best === 0
                ? `<div class="hs-empty">${t('noStreakYet')}</div>`
                : '';
        m.innerHTML = `
            <div class="overlay-card streak-card">
                <h2>${t('dailyStreak')}</h2>
                <div class="streak-stats">
                    <div class="streak-pill"><span>${t('currentStreak')}</span><strong>${summary.current}</strong></div>
                    <div class="streak-pill"><span>${t('bestStreak')}</span><strong>${summary.best}</strong></div>
                </div>
                <div class="streak-label">${t('last14Days')}</div>
                <div class="streak-grid" role="list">${cellHtml}</div>
                ${empty}
                <div class="btn-row">
                    <button id="streakClose" class="btn primary">${t('close')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        const close = () => {
            m.style.display = 'none';
            onClose && onClose();
        };
        m.querySelector('#streakClose')?.addEventListener('click', close);
    }

    hideStreak() {
        if (this.els.streakScreen) this.els.streakScreen.style.display = 'none';
    }

    /** Keyboard-shortcuts help overlay. Mirrors the H hotkey. */
    showHelp(onClose) {
        this.hudInfo?.hide();
        const m = this.els.helpScreen;
        if (!m) return;
        const rows = [
            ['WASD / ←↑↓→', t('helpKeyMove')],
            ['1 / 2 / 3', t('upgradeSelect')],
            ['P / Esc', t('helpKeyPause')],
            ['M', t('helpKeyMute')],
            ['H / ?', t('helpKeyHelp')],
            ['L', t('helpKeyLanguage')],
            [',', t('helpKeySettings')],
            ['Enter / Space', t('helpKeyConfirm')]
        ];
        m.innerHTML = `
            <div class="overlay-card help-card">
                <h2>${t('helpTitle')}</h2>
                <div class="help-rows">
                    ${rows
                        .map(
                            ([k, v]) =>
                                `<div class="help-row"><kbd>${k}</kbd><span>${v}</span></div>`
                        )
                        .join('')}
                </div>
                <div class="btn-row">
                    <button id="helpClose" class="btn primary">${t('close')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        const close = () => {
            m.style.display = 'none';
            onClose && onClose();
        };
        m.querySelector('#helpClose')?.addEventListener('click', close);
    }

    hideHelp() {
        if (this.els.helpScreen) this.els.helpScreen.style.display = 'none';
    }

    /** First-launch / on-demand "How to play" overlay. */
    showHowToPlay(onClose) {
        const m = this.els.howToPlayScreen;
        if (!m) return;
        m.innerHTML = `
            <div class="overlay-card howto-card">
                <h2>${t('howToTitle')}</h2>
                <ol class="howto-list">
                    <li>${t('howToBody1')}</li>
                    <li>${t('howToBody2')}</li>
                    <li>${t('howToBody3')}</li>
                    <li>${t('howToBody4')}</li>
                </ol>
                <div class="btn-row">
                    <button id="howtoClose" class="btn primary">${t('gotIt')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        const close = () => {
            m.style.display = 'none';
            onClose && onClose();
        };
        m.querySelector('#howtoClose')?.addEventListener('click', close);
    }

    hideHowToPlay() {
        if (this.els.howToPlayScreen) this.els.howToPlayScreen.style.display = 'none';
    }

    /**
     * iter-15: replay menu. Shows a short summary of the saved replay and
     * three speed buttons (1×, 2×, 4×). When `blob` is null we render a
     * "no replay yet" empty state and only show Close.
     */
    showReplayMenu(blob, onPlay) {
        let m = document.getElementById('replayScreen');
        if (!m) {
            m = document.createElement('div');
            m.id = 'replayScreen';
            m.className = 'overlay';
            m.style.display = 'none';
            const container = document.getElementById('gameContainer');
            container?.appendChild(m);
        }
        if (!blob) {
            m.innerHTML = `
                <div class="overlay-card replay-card">
                    <h2>${t('replayLastRun')}</h2>
                    <div class="hs-empty">${t('noReplay')}</div>
                    <div class="btn-row">
                        <button id="replayClose" class="btn primary">${t('close')}</button>
                    </div>
                </div>`;
            m.style.display = 'flex';
            m.querySelector('#replayClose')?.addEventListener('click', () => {
                m.style.display = 'none';
            });
            return;
        }
        const mm = Math.floor((blob.finalTime || 0) / 60)
            .toString()
            .padStart(2, '0');
        const ss = Math.floor((blob.finalTime || 0) % 60)
            .toString()
            .padStart(2, '0');
        m.innerHTML = `
            <div class="overlay-card replay-card">
                <h2>${t('replayLastRun')}</h2>
                <div class="replay-summary">
                    <div><strong>${t('time')}:</strong> ${mm}:${ss}</div>
                    <div><strong>${t('level')}:</strong> ${blob.finalLevel ?? 1}</div>
                    <div><strong>${t('kills')}:</strong> ${blob.finalKills ?? 0}</div>
                    <div><strong>${t('stage')}:</strong> ${t(`stage_${blob.stage}_name`) || blob.stage}</div>
                </div>
                <div class="btn-row" role="group" aria-label="${t('replaySpeed')}">
                    <button class="btn primary" data-replay-speed="1">1×</button>
                    <button class="btn ghost" data-replay-speed="2">2×</button>
                    <button class="btn ghost" data-replay-speed="4">4×</button>
                </div>
                <div class="btn-row">
                    <button id="replayClose" class="btn ghost">${t('close')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        const close = () => {
            m.style.display = 'none';
        };
        m.querySelectorAll('[data-replay-speed]').forEach((b) =>
            b.addEventListener('click', () => {
                const s = parseFloat(b.dataset.replaySpeed) || 1;
                close();
                onPlay && onPlay(s);
            })
        );
        m.querySelector('#replayClose')?.addEventListener('click', close);
    }

    showLeaderboard(normalScores, speedrunScores, onClose) {
        const m = this.els.leaderboardScreen;
        if (!m) return;
        const renderRow = (r, i) => {
            const mm = Math.floor((r.timeSurvived ?? 0) / 60)
                .toString()
                .padStart(2, '0');
            const ss = Math.floor((r.timeSurvived ?? 0) % 60)
                .toString()
                .padStart(2, '0');
            const d = new Date(r.date || 0);
            const dstr = isNaN(d.getTime())
                ? '—'
                : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
                      d.getDate()
                  ).padStart(2, '0')}`;
            const ws =
                Array.isArray(r.weapons) && r.weapons.length
                    ? r.weapons.map((id) => t(`weapon_${id}_name`) || id).join(' + ')
                    : '—';
            const result = Number.isInteger(r.endlessRound) && r.endlessRound > 0
                ? text(`无尽 ${r.endlessRound}`, `Endless ${r.endlessRound}`)
                : r.cleared ? text('通关', 'Cleared') : '';
            const nh = r.noHit ? `<span class="no-hit">${t('noHit')}</span>` : '';
            return `<div class="hs-row wide"><span>${i + 1}</span><span>${mm}:${ss}${result ? `<small class="score-result">${result}</small>` : ''}</span><span>Lv.${r.level ?? 1}</span><span>${r.kills ?? 0}</span><span class="weapons">${ws}</span><span>${dstr}</span><span>${nh}</span></div>`;
        };
        const renderSpeedRow = (r, i) => {
            const ms = r.timeMs || 0;
            const mm = Math.floor(ms / 60000)
                .toString()
                .padStart(2, '0');
            const ss = Math.floor((ms % 60000) / 1000)
                .toString()
                .padStart(2, '0');
            const ml = Math.floor(ms % 1000)
                .toString()
                .padStart(3, '0');
            const d = new Date(r.date || 0);
            const dstr = isNaN(d.getTime())
                ? '—'
                : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
                      d.getDate()
                  ).padStart(2, '0')}`;
            const ws =
                Array.isArray(r.weapons) && r.weapons.length
                    ? r.weapons.map((id) => t(`weapon_${id}_name`) || id).join(' + ')
                    : '—';
            return `<div class="hs-row wide"><span>${i + 1}</span><span>${mm}:${ss}.${ml}</span><span>Lv.${r.level ?? 1}</span><span>${r.kills ?? 0}</span><span class="weapons">${ws}</span><span>${dstr}</span></div>`;
        };
        m.innerHTML = `
            <div class="overlay-card leaderboard-card">
                <h2>${t(this.game.scoreMode==='chaos'?'chaosBoard':'classicBoard')}</h2>
                <section class="lb-section">
                    <h3>${t('highScores')} (${normalScores.length})</h3>
                    <div class="hs-list scroll">
                        ${
                            normalScores.length
                                ? `<div class="hs-head wide"><span>#</span><span>${t('time')}</span><span>${t('level')}</span><span>${t('kills')}</span><span>${t('weapons')}</span><span>${t('date')}</span><span>${t('noHit')}</span></div>` +
                                  normalScores.map(renderRow).join('')
                                : `<div class="hs-empty">${t('noHighScores')}</div>`
                        }
                    </div>
                </section>
                <section class="lb-section" hidden>
                    <h3>${t('speedrun')} (${speedrunScores.length})</h3>
                    <div class="hs-list scroll">
                        ${
                            speedrunScores.length
                                ? `<div class="hs-head wide"><span>#</span><span>${t('time')}</span><span>${t('level')}</span><span>${t('kills')}</span><span>${t('weapons')}</span><span>${t('date')}</span></div>` +
                                  speedrunScores.map(renderSpeedRow).join('')
                                : `<div class="hs-empty">${t('noHighScores')}</div>`
                        }
                    </div>
                </section>
                <textarea id="lbJson" class="lb-json" rows="4" aria-label="${t('paste')}" placeholder='${t('paste')}'></textarea>
                <div class="btn-row">
                    <button id="lbExport" class="btn ghost">${t('export')}</button>
                    <button id="lbImport" class="btn ghost">${t('import')}</button>
                    <button id="lbClose" class="btn primary">${t('close')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        const close = () => {
            m.style.display = 'none';
            onClose && onClose();
        };
        m.querySelector('#lbClose')?.addEventListener('click', close);
        const ta = m.querySelector('#lbJson');
        m.querySelector('#lbExport')?.addEventListener('click', () => {
            if (ta) ta.value = JSON.stringify({ normal: normalScores, speedrun: speedrunScores });
        });
        m.querySelector('#lbImport')?.addEventListener('click', () => {
            if (!ta?.value?.trim()) return;
            try {
                const parsed = JSON.parse(ta.value);
                // Caller wires the merge into storage; here we just fire an event.
                const ev = new CustomEvent('vs-leaderboard-import', { detail: parsed });
                window.dispatchEvent(ev);
            } catch (err) {
                console.warn('[ui] Import JSON parse failed', err);
                ta.value = `${t('invalidJson')}: ${err.message}`;
            }
        });
    }

    hideLeaderboard() {
        if (this.els.leaderboardScreen) this.els.leaderboardScreen.style.display = 'none';
    }

    /**
     * Render the achievements gallery as a grid of locked/unlocked cards.
     * @param {Record<string, number>} unlocked - id → unlock timestamp
     * @param {() => void} onClose
     */
    showAchievements(unlocked, onClose) {
        const m = this.els.achievementsScreen;
        if (!m) return;
        const total = ACHIEVEMENTS.length;
        const earned = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length;
        m.innerHTML = `
            <div class="overlay-card achievements-card">
                <h2>${t('achievements')} <span class="ach-count">${earned} / ${total}</span></h2>
                <div class="ach-grid">
                    ${ACHIEVEMENTS.map((a) => {
                        const got = !!unlocked[a.id];
                        return `
                            <div class="ach-card ${got ? 'earned' : 'locked'}">
                                <div class="ach-card-icon">${got ? a.icon : '🔒'}</div>
                                <div class="ach-card-name">${got ? t(`ach_${a.id}_name`) || a.name : '???'}</div>
                                <div class="ach-card-desc">${t(`ach_${a.id}_desc`) || a.description}</div>
                            </div>`;
                    }).join('')}
                </div>
                <div class="btn-row">
                    <button id="achClose" class="btn primary">${t('close')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        const close = () => {
            m.style.display = 'none';
            onClose && onClose();
        };
        m.querySelector('#achClose')?.addEventListener('click', close);
    }

    hideAchievements() {
        if (this.els.achievementsScreen) this.els.achievementsScreen.style.display = 'none';
    }

    updateHud(game) {
        const p = game.player;
        this.els.hp.textContent = Math.ceil(p.hp);
        this.els.maxHp.textContent = Math.ceil(p.maxHp);
        const bar=this.els.hpBar, pct=Math.max(0,p.hp/p.maxHp), glass=p.blessing==='glass';
        const width=pct*(glass?50:100)+'%';
        bar.style.width=width;
        bar.style.background=pct<=0.3?'#fb354a':pct<=0.5?'#ff9e38':'#47dc98';
        const track=bar.parentElement;
        track.classList.toggle('halved',glass);
        document.getElementById('hpTrail').style.width=width;
        const mark=document.getElementById('glassMark');mark.hidden=!glass;
        if(glass)mark.textContent=text('玻璃大炮  ·  生命上限 −50%','Glass Cannon  ·  Max HP −50%')+`  ${Math.ceil(p.fullHp)} → ${Math.ceil(p.maxHp)}`;
        const status=document.getElementById('runStatus');
        const line=[p.blessing&&!glass?blessingName(p.blessing):'',p.lives?'♥ ×'+p.lives:'',p.barrier?'◈ '+Math.ceil(p.barrier):'',p.guard?'♢ '+Math.ceil(p.guard)+'s':text('♢ 绝境求生','♢ Last stand'),Object.keys(p.bonus).length?text('宝箱 +','Chest +')+Object.values(p.bonus).reduce((n,b)=>n+b.count,0):''].filter(Boolean).join('  ·  ');
        if(status.textContent!==line){status.textContent=line;status.title=[text('生命高于 70% 时抵挡致命伤害，冷却 90 秒','Block lethal damage above 70% HP · 90s cooldown'),...Object.values(p.bonus).map(v=>t(`passive_${v.def.id}_name`)+' ×'+v.count)].join('\n');}
        this.els.level.textContent = p.level;
        this.els.expBar.style.width = Math.min(100, (p.exp / p.expToNext) * 100) + '%';

        const m = Math.floor(game.gameTime / 60)
            .toString()
            .padStart(2, '0');
        const s = Math.floor(game.gameTime % 60)
            .toString()
            .padStart(2, '0');
        this.els.time.textContent = `${m}:${s}`;
        this.els.kills.textContent = game.kills;

        if (this.els.highScore) {
            const hs = game.save.modeScores?.[game.chaos?'chaos':'classic']?.highScore || (game.chaos?{timeSurvived:0,kills:0}:game.save.highScore);
            const hm = Math.floor(hs.timeSurvived / 60)
                .toString()
                .padStart(2, '0');
            const hsec = Math.floor(hs.timeSurvived % 60)
                .toString()
                .padStart(2, '0');
            this.els.highScore.textContent = `${t('highScore')}: ${hm}:${hsec} · ${hs.kills}K`;
        }

        if (this.els.waveLabel && game.currentWave) {
            this.els.waveLabel.textContent = game.endless ? text('无尽模式', 'Endless') : `${t('wave')}: ${game.currentWave.label}`;
        }

        this.hudInfo ??= new HudInfo(game);
        this.hudInfo.update(this.els, p);

        if (this.els.endlessHud) {
            this.els.endlessHud.hidden = !game.endless;
            if (game.endless) {
                this.els.bossHud.style.display = 'none';
                this.updateEndlessHud(game.endless);
                return;
            }
        }
        // Top-center Boss / Elite HP bar
        if (this.els.bossHud) {
            const activeBoss = game.enemies?.find((e) => (e.boss || e.elite) && e.hp > 0);
            if (activeBoss && !game.arrival) {
                this.els.bossHud.style.display = 'block';
                const bName = t(`boss_${activeBoss.id}_name`) || activeBoss.type?.name || activeBoss.id;
                const icon = activeBoss.elite ? '🔥' : '💀';
                if (this.els.bossHudName) {
                    this.els.bossHudName.textContent = `${icon} ${bName} · ${Math.ceil(activeBoss.hp)} / ${Math.ceil(activeBoss.maxHp)}`;
                }
                if (this.els.bossHudFill) {
                    const pct = Math.max(0, Math.min(100, (activeBoss.hp / activeBoss.maxHp) * 100));
                    this.els.bossHudFill.style.width = `${pct}%`;
                }
            } else {
                this.els.bossHud.style.display = 'none';
            }
        }
    }

    updateEndlessHud(run) {
        const host = this.els.endlessHud;
        if (this._hudBosses !== run.bosses) {
            this._hudBosses = run.bosses;
            host.innerHTML = `<div class="round-label"></div><div class="boss-group">${run.bosses.map(b => `
                <div class="boss-mini" style="--boss:${bossColors[b.id]}">
                    <canvas width="88" height="88"></canvas>
                    <div><b>${t(`boss_${b.id}_name`)}</b><span></span><div class="boss-meter"><i></i></div></div>
                </div>`).join('')}</div>`;
            this._bossBars = Array.from(host.querySelectorAll('.boss-mini'), (node, i) => {
                drawFoe(node.querySelector('canvas').getContext('2d'), run.bosses[i].type, 44, 44, 42);
                return { node, label: node.querySelector('span'), fill: node.querySelector('i') };
            });
        }
        const title = text(`无尽 · 第 ${run.round} 轮`, `Endless · Wave ${run.round}`) +
            (run.rage ? text(`　狂暴 ×${run.rage}`, `   Enraged ×${run.rage}`) : '');
        if (host.firstChild.textContent !== title) host.firstChild.textContent = title;
        run.bosses.forEach((boss, i) => {
            const bar = this._bossBars[i];
            const pct = Math.max(0, Math.ceil(100 * boss.hp / boss.maxHp));
            if (pct === bar.pct) return;
            bar.pct = pct;
            bar.label.textContent = pct ? `${pct}%` : text('已击败','Slain');
            bar.node.classList.toggle('slain', !pct);
            bar.fill.style.width = `${pct}%`;
        });
    }

    showCheckpoint(game, decide) {
        this.hudInfo?.hide();
        const panel = document.getElementById('checkpoint');
        const duration = `${String(Math.floor(CONFIG.SURVIVAL_LIMIT / 60)).padStart(2, '0')}:${String(CONFIG.SURVIVAL_LIMIT % 60).padStart(2, '0')}`;
        const mode = t(game.chaos ? 'chaos' : 'classic');
        const stage = t(`stage_${game.stageId}_name`);
        panel.innerHTML = `
            <section class="checkpoint-card">
                <div class="checkpoint-medal"><canvas width="200" height="200"></canvas></div>
                <div class="checkpoint-kicker">${mode}　·　${stage}</div>
                <h2 id="checkpointTitle">${text('生存挑战完成','Survival complete')}</h2>
                <div class="checkpoint-stats">
                    <div><strong>${duration}</strong>${t('finalTime')}</div>
                    <div><strong>${game.kills}</strong>${t('finalKills')}</div>
                    <div><strong>${game.player.level}</strong>${t('finalLevel')}</div>
                </div>
                <h3>${text('是否继续挑战？','Keep fighting?')}</h3>
                <p>${text('保留当前构筑。前三轮同时迎战 2 位首领，第 4 轮起增至 3 位。',
                    'Keep your build. Face two bosses per wave, then three from wave 4.')}
                    <br>${text('每 12 秒叠加狂暴，换轮保留。首领逐轮增强，击杀无奖励。',
                    'Rage stacks every 12s across waves. Bosses get stronger and drop no rewards.')}</p>
                <div class="checkpoint-actions">
                    <button id="finishRun"><kbd>1</kbd>${text('结束并结算','Finish run')}</button>
                    <button id="playEndless"><kbd>2</kbd>${text('开启无尽模式','Enter endless')}</button>
                </div>
            </section>`;
        drawHero(panel.querySelector('canvas').getContext('2d'),game.player.buildMode,100,100,96);
        const buttons = [...panel.querySelectorAll('button')];
        const close = (index) => {
            if (panel.hidden) return;
            window.removeEventListener('keydown', onKey, true);
            panel.hidden = true;
            panel.replaceChildren();
            decide(index === 1);
        };
        const onKey = e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            e.stopImmediatePropagation();
            e.preventDefault();
            if (e.repeat) return;
            const index = buttons.indexOf(document.activeElement);
            if (e.key === 'Tab' || e.key.startsWith('Arrow')) buttons[index === 0 ? 1 : 0].focus();
            else if (e.key === '1' || e.key === '2') close(Number(e.key)-1);
            else if (index >= 0 && (e.key === 'Enter' || e.key === ' ')) close(index);
        };
        buttons.forEach((button, i) => button.onclick = () => close(i));
        panel.hidden = false;
        buttons[0].focus({preventScroll:true});
        window.addEventListener('keydown', onKey, true);
    }

    setFps(fps, show) {
        if (!this.els.fpsCounter) return;
        this.els.fpsCounter.style.display = show ? 'block' : 'none';
        this.els.fpsCounter.textContent = `${Math.round(fps)} fps`;
    }

    showLevelUp(player, onPick) {
        this.hideLevelUp();
        this.hudInfo?.hide();
        const options = this.els.upgradeOptions;
        options.innerHTML = '';
        const pool = buildUpgradePool(player);
        // pool is [...live, ...maxed]. We pick from `live` first, fall back to
        // maxed only when there is nothing else to surface.
        const liveCount = pool.filter((p) => isUpgradeLive(player, p)).length;
        const livePool = pool.slice(0, liveCount);
        const maxedPool = pool.slice(liveCount);
        const count=player.blessing==='luck'?4:3;
        options.classList.toggle('four',count===4);
        const picks = pickN(livePool,count);
        while (picks.length < count && maxedPool.length) {
            const i = Math.floor(Math.random() * maxedPool.length);
            picks.push(maxedPool.splice(i, 1)[0]);
        }

        if (!picks.length) {
            player.hp = player.maxHp;
            onPick(null);
            return;
        }
        this.showingPreviewGuide = picks.some((up) => up.type === 'weapon'&&!locked(player,up)) &&
            !this.game.save.flags?.weaponPreviewSeen;
        const touch = window.matchMedia('(pointer: coarse)').matches;
        this.els.upgradeHint.textContent = touch
            ? text('点武器画面预览，点名称或说明选择升级','Tap weapon art to preview. Tap its name or description to choose.')
            : t('previewGuide');
        this.els.upgradeHint.hidden = !this.showingPreviewGuide;
        this.els.levelUpMenu.querySelector('.upgrade-keys').textContent = t('upgradeKeys');
        this.els.levelUpMenu.querySelector('h2').textContent = t('chooseUpgrade');
        const sealed=picks.map(up=>locked(player,up));
        const allLocked=sealed.every(Boolean);
        const help=this.els.levelUpMenu.querySelector('.upgrade-keys');
        if(count===4)help.textContent=text('1 / 2 / 3 / 4  快速选择　·　方向键切换　·　回车确认','1 / 2 / 3 / 4  ·  Arrows to select  ·  Enter to confirm');
        if(allLocked){help.innerHTML=`<button class="pass-draft">${touch ? text('全部封锁 · 点击跳过','All sealed · Tap to pass') : text('全部封锁 · 空格跳过本次升级','All sealed · Space to pass')}</button>`;
            help.firstChild.onclick=()=>onPick(null);}
        let picked = false;
        const select = (index) => {
            if (picked || sealed[index] || !picks[index] || this.els.helpScreen?.style.display === 'flex') return;
            picked = true;
            onPick(isUpgradeLive(player, picks[index]) ? picks[index] : null);
        };
        const reduced = this.game._reducedMotion();
        let activePreview;
        const preview = (next) => {
            if (next === activePreview) return;
            activePreview?.stop();
            activePreview = next;
            activePreview?.play();
        };
        for (const [index, up] of picks.entries()) {
            const div = document.createElement('div');
            div.className = 'upgrade-option';
            div.setAttribute('role', 'menuitem');
            const existing =
                up.type === 'weapon'
                    ? player.weapons.find((w) => w.id === up.data.id)
                    : player.passives[up.data.id];
            const lvl = up.type === 'weapon' ? (existing?.level ?? 0) : (existing?.count ?? 0);
            const isMaxed =
                up.type === 'weapon'
                    ? lvl >= CONFIG.WEAPON_MAX_LEVEL
                    : lvl >= CONFIG.PASSIVE_MAX_STACK;
            const next = isMaxed ? lvl : lvl + 1;
            const label = isMaxed ? t('upgradeMaxed') : lvl === 0 ? t('upgradeNew') :
                up.type === 'weapon' ? `Lv.${lvl} → ${next}` : `×${lvl} → ×${next}`;
            const prefix = up.type === 'weapon' ? 'weapon' : 'passive';
            const itemName = t(`${prefix}_${up.data.id}_name`) || up.data.name;
            const itemDesc = t(`${prefix}_${up.data.id}_desc`) || up.data.description;
            const evolveName = up.data.evolveName
                ? t(`weapon_${up.data.id}_evolve`) || up.data.evolveName
                : '';
            const willEvolve =
                up.type === 'weapon' &&
                !isMaxed &&
                lvl + 1 === up.data.evolveLevel &&
                evolveName;
            const evoHtml = willEvolve
                ? `<div class="evolve-tag">→ ${evolveName}</div>`
                : '';
            const isPact = up.type === 'passive' && !!up.data.riskReward;
            const kind = isPact ? 'pact' : up.type === 'weapon' ? 'weapon' : 'stat';
            const category = t({ weapon: 'upgradeWeapon', stat: 'upgradeStat', pact: 'upgradePact' }[kind]);
            let synHtml = '';
            if (up.type === 'weapon' && up.data.category && SYNERGIES[up.data.category]) {
                const cat = up.data.category;
                const synDef = SYNERGIES[cat];
                const curCount = player.getSynergyState?.()?.[cat]?.count || 0;
                const nextCount = lvl === 0 ? curCount + 1 : curCount;
                if (lvl === 0 && nextCount === 2) {
                    synHtml = `<div class="syn-tag highlight">✨ ${t('synergyWillActivate2')}【${t(`synergy_${cat}_t2_name`)}】(${curCount}→2/3)</div>`;
                } else if (lvl === 0 && nextCount === 3) {
                    synHtml = `<div class="syn-tag gold">🌟 ${t('synergyWillActivate3')}【${t(`synergy_${cat}_t3_name`)}】(${curCount}→3/3)</div>`;
                } else {
                    synHtml = `<div class="syn-tag">${synDef.icon} ${t(`synergy_${cat}_name`)} (${curCount}/3)</div>`;
                }
            }
            div.classList.add(kind);
            if (isMaxed) div.classList.add('maxed');
            div.tabIndex = 0;
            div.setAttribute('aria-keyshortcuts', String(index + 1));
            div.setAttribute('aria-label', `${index + 1}. ${category} · ${itemName} ${label}. ${itemDesc}`);
            if(sealed[index]){
                div.classList.add('sealed');div.tabIndex=-1;div.setAttribute('aria-disabled','true');
                div.innerHTML=`<kbd>${index+1}</kbd><strong>╳</strong><b>${text('极致专精','Mastery')}</b><span>${text('武器栏已满 · 已封锁','Weapon slots full')}</span>`;
                options.appendChild(div);continue;
            }
            const art = kind === 'weapon'
                ? `<canvas width="560" height="272"></canvas><span class="play-sample">▶ ${t('preview')}</span>`
                : kind === 'pact' ? '<canvas width="200" height="200"></canvas>'
                : `<span class="stat-emblem">${up.data.icon}</span>`;
            let description = itemDesc;
            if (up.data.id === PASSIVES.LIFE_LEECH.id && !isMaxed) {
                const currentChance = Math.round(player.getLifeLeechChance() * 100);
                const nextChance = Math.round(player.getLifeLeechChance(1) * 100);
                description = `${t('leechOnHit')} ${currentChance}% → ${nextChance}%<br><small>${t('leechHeal')}</small>`;
            }
            if (isPact) {
                const parts = itemDesc.split(/[,，]\s*/);
                const cost = parts.pop();
                description = `<div class="gain"><b>${t('upgradeBenefit')}</b> ${parts.join(' · ')}</div>
                    <div class="cost"><b>${t('upgradeCost')}</b> ${cost}</div>`;
            }
            const limit = kind === 'weapon' ? CONFIG.WEAPON_MAX_LEVEL : CONFIG.PASSIVE_MAX_STACK;
            const marks = Array.from({ length: limit }, (_, i) =>
                `<i class="${i < lvl ? 'owned' : i < next ? 'next' : ''}"></i>`).join('');
            div.innerHTML = `
                <div class="upgrade-head"><kbd>${index + 1}</kbd>${category}<small>${label}</small></div>
                <div class="upgrade-art" aria-hidden="true">${art}</div>
                <div class="upgrade-copy"><div class="name">${itemName}</div>
                <div class="desc">${description}</div>${evoHtml}${synHtml}</div>
                <div class="upgrade-rank" aria-hidden="true">${marks}</div>`;
            if(kind==='weapon'){
                const id=up.data.id,mut=existing?.mutation;
                const future=new Weapon(up.data);future.level=next;
                const stats=[`${t('hudHit')} ${+future.getDamage(player).toFixed(1)}`, `${Math.round(future.getRange(player))}px`];
                if(up.data.type!=='orbit')stats.push(`${+future.getCooldown(player).toFixed(2)}s`);
                const lines=div.querySelector('.upgrade-copy');
                lines.querySelector('.desc').textContent=stats.join('  ·  ');
                lines.querySelector('.desc').title=itemDesc;
                lines.querySelector('.evolve-tag')?.remove();
                const syn=SYNERGIES[up.data.category];
                if(syn)lines.querySelector('.syn-tag').title=syn.weapons.map(key=>t(`weapon_${key}_name`)).join(' / ')+'\n'+[2,3].map(k=>t(`synergy_${up.data.category}_t${k}_desc`)).join('\n');
                if(player.chaos)lines.insertAdjacentHTML('beforeend',`<div class="track mut ${next===3?'now':''}" title="${[0,1,2].map(i=>mutationName(id,i)).join(' / ')}">◆ Lv.3　${mut!=null?mutationName(id,mut):next===3?text('本次随机变异','Mutates now'):text('随机变异','Mutation')}</div>`);
                lines.insertAdjacentHTML('beforeend',`<div class="track evo ${willEvolve?'now':''}" title="${itemDesc}">✦ Lv.5　${willEvolve?text('本次质变 · ','Now · '):''}${evolveName}</div>`);
            }
            const canvas = div.querySelector('canvas');
            if (isPact) drawHero(canvas.getContext('2d'), up.data.id, 100, 100, 100);
            const sample = kind === 'weapon' ? weaponPreview(canvas, up.data, next, player.buildMode, reduced,existing?.mutation) : null;
            if(sample){
                for(const node of div.querySelectorAll('.track')) {
                    node.onpointerenter=e=>{if(e.pointerType==='touch')return;preview(null);preview(weaponPreview(canvas,up.data,node.classList.contains('evo')?5:3,player.buildMode,reduced,existing?.mutation??(node.classList.contains('mut')?'cycle':null)));};
                    node.onpointerleave=()=>preview(sample);
                }
            }
            div.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') preview(sample); });
            div.addEventListener('pointerleave', (e) => {
                if (e.pointerType !== 'touch' && activePreview === sample) preview(null);
            });
            div.addEventListener('focus', () => preview(sample));
            div.addEventListener('blur', () => { if (activePreview === sample) preview(null); });
            div.addEventListener('click', (e) => {
                if (sample && e.target.closest(touch ? '.upgrade-art' : '.play-sample')) {
                    preview(sample);
                    return;
                }
                select(index);
            });
            options.appendChild(div);
        }
        const onKey = (e) => {
            if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.defaultPrevented ||
                this.els.helpScreen?.style.display === 'flex' ||
                e.target?.closest?.('input, textarea, select, [contenteditable=true]')) return;
            const index = Array.from(options.children).indexOf(document.activeElement);
            const digit = /^[1234]$/.test(e.key) ? e.key : /^(Digit|Numpad)[1234]$/.test(e.code) ? e.code.slice(-1) : null;
            const direction = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 :
                ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 0;
            if (!digit && !direction && !['Enter', ' ', 'Tab'].includes(e.key)) return;
            e.preventDefault();
            e.stopPropagation();
            if(allLocked){if(!e.repeat && (e.key===' '||e.key==='Enter'))onPick(null);return;}
            if (direction || e.key === 'Tab') {
                const step = direction || (e.shiftKey ? -1 : 1);
                let idx=index;
                do {idx=(idx+step+picks.length)%picks.length;} while(sealed[idx]);
                options.children[idx].focus();
            } else if (!e.repeat) select(digit ? Number(digit) - 1 : index);
        };
        window.addEventListener('keydown', onKey, true);
        this._closeUpgrade = () => {
            window.removeEventListener('keydown', onKey, true);
            preview(null);
        };
        this.els.levelUpMenu.style.display = 'flex';
        this.els.levelUpMenu.querySelector('.levelup').scrollTop = 0;
        (allLocked?help.firstChild:options.children[sealed.indexOf(false)]).focus({preventScroll:true});
    }

    hideLevelUp() {
        this._closeUpgrade?.();
        this._closeUpgrade = null;
        this.showingPreviewGuide = false;
        this.els.levelUpMenu.style.display = 'none';
    }

    showBossBanner(key = 'bossIncoming') {
        if (!this.els.bossBanner) return;
        this._activeBannerKey = key;
        this.els.bossBanner.textContent = t(key);
        this.els.bossBanner.classList.add('visible');
        clearTimeout(this._bannerTimer);
        this._bannerTimer = setTimeout(() => {
            this.els.bossBanner.classList.remove('visible');
            this._activeBannerKey = null;
        }, 2500);
    }

    /**
     * Re-translate any sticky DOM text that does not flow through updateHud.
     * iter-16 bug-bash: previously this only refreshed the boss banner, so
     * every static menu/HUD label tagged with `data-i18n` was stuck on the
     * locale that was active at boot. Now we walk the document once and
     * write the new translation into every tagged node — cheap (one query
     * per locale change, never per frame) and works for the whole DOM
     * regardless of whether a particular overlay is visible at the time.
     */
    onLocaleChanged() {
        if (this._activeBannerKey && this.els.bossBanner) {
            this.els.bossBanner.textContent = t(this._activeBannerKey);
        }
        if (typeof document === 'undefined') return;
        const nodes = document.querySelectorAll('[data-i18n]');
        for (const el of nodes) {
            const key = el.getAttribute('data-i18n');
            if (!key) continue;
            // Preserve any non-text children (e.g. the stage chip <span> nested
            // inside the Stage button) by only rewriting the leading text node.
            const firstText = Array.from(el.childNodes).find((n) => n.nodeType === 3 /* Text */);
            const translated = t(key);
            if (firstText) {
                firstText.nodeValue = translated;
            } else {
                el.textContent = translated;
            }
        }
        // Stage chip is composed dynamically from the active stage id, not a
        // raw i18n key — refresh it explicitly so the icon + name swap with
        // the locale (e.g. "Whisperwood" → "低语森林").
        if (this.game?.stageId && typeof this.updateStageChip === 'function') {
            this.updateStageChip(this.game.stageId);
        }
        if (this.els.buildModePicker && typeof this.renderBuildModePicker === 'function') {
            this.renderBuildModePicker(
                this.game?.save?.settings?.buildMode || 'standard',
                this._onBuildModePick
            );
        }
    }

    renderBuildModePicker(selectedId, onSelect) {
        const host = this.els.buildModePicker;
        if (!host) return;
        this._onBuildModePick = onSelect;
        const activeId = STARTING_MODES.some((m) => m.id === selectedId) ? selectedId : 'standard';
        host.innerHTML = `
            <div class="build-mode-title">${t('buildModeTitle')}</div>
            <div class="build-mode-grid" role="radiogroup" aria-label="${t('buildModeTitle')}">
                ${STARTING_MODES.map((m) => {
                    const isActive = m.id === activeId;
                    const isPact = !!m.passiveId;
                    return `
                        <button type="button" class="build-mode-card${isPact ? ' pact' : ''}${isActive ? ' active' : ''}" data-build-mode="${m.id}" role="radio" aria-checked="${isActive}">
                            <canvas class="hero-portrait" width="112" height="112" aria-hidden="true"></canvas>
                            <div class="build-mode-name">${t(`mode_${m.id}_name`) || m.name}</div>
                            <div class="build-mode-desc">${t(`mode_${m.id}_desc`) || m.description}</div>
                        </button>`;
                }).join('')}
            </div>`;
        host.querySelectorAll('[data-build-mode]').forEach((btn) => {
            const ctx = btn.querySelector('.hero-portrait').getContext('2d');
            drawHero(ctx, btn.dataset.buildMode, 56, 56, 56);
            btn.addEventListener('click', () => {
                const id = btn.dataset.buildMode;
                onSelect && onSelect(id);
                this.renderBuildModePicker(id, onSelect);
                host.querySelector(`[data-build-mode="${id}"]`).focus();
            });
        });
    }

    showPause() {
        this.hudInfo?.hide();
        this.els.pauseMenu.style.display = 'flex';
    }
    hidePause() {
        this.els.pauseMenu.style.display = 'none';
    }

    showAchievementToast(ach) {
        const host = this.els.achievementToasts;
        if (!host) return;
        const el = document.createElement('div');
        el.className = 'ach-toast';
        el.innerHTML = `
            <div class="ach-icon">${ach.icon}</div>
            <div class="ach-body">
                <div class="ach-title">${t('achievementUnlocked')}</div>
                <div class="ach-name">${t(`ach_${ach.id}_name`) || ach.name}</div>
                <div class="ach-desc">${t(`ach_${ach.id}_desc`) || ach.description}</div>
            </div>`;
        host.appendChild(el);
        // fade-in
        requestAnimationFrame(() => el.classList.add('visible'));
        setTimeout(() => {
            el.classList.remove('visible');
            setTimeout(() => el.remove(), 500);
        }, 3500);
    }

    showSynergyToast(id, tier) {
        const host = this.els.achievementToasts;
        const def = SYNERGIES[id];
        if (!host || !def) return;
        const el = document.createElement('div');
        el.className = `ach-toast syn-toast ${tier >= 3 ? 'syn-gold' : 'syn-silver'}`;
        el.innerHTML = `
            <div class="ach-icon">${def.icon}</div>
            <div class="ach-body">
                <div class="ach-title">${t('synergyActivated')} (${tier}/3)</div>
                <div class="ach-name">${t(`synergy_${id}_t${tier}_name`)}</div>
                <div class="ach-desc">${t(`synergy_${id}_t${tier}_desc`)}</div>
            </div>`;
        host.appendChild(el);
        requestAnimationFrame(() => el.classList.add('visible'));
        setTimeout(() => {
            el.classList.remove('visible');
            setTimeout(() => el.remove(), 500);
        }, 4000);
    }

    showBossSkillToast(skillDef) {
        const host = this.els.achievementToasts;
        if (!host || !skillDef) return;
        const el = document.createElement('div');
        el.className = 'ach-toast boss-skill-toast';
        el.innerHTML = `
            <div class="ach-icon">${skillDef.icon}</div>
            <div class="ach-body">
                <div class="ach-title">${t('bossSkillLearned')}</div>
                <div class="ach-name">${t(`boss_skill_${skillDef.id}_name`)}</div>
                <div class="ach-desc">${t(`boss_skill_${skillDef.id}_desc`)}</div>
            </div>`;
        host.appendChild(el);
        requestAnimationFrame(() => el.classList.add('visible'));
        setTimeout(() => {
            el.classList.remove('visible');
            setTimeout(() => el.remove(), 500);
        }, 4500);
    }

    showSettings(settings, onChange, onClose, onReset, opts = {}) {
        const m = this.els.settingsMenu;
        // iter-19: vibration row is only useful on devices with the
        // navigator.vibrate API. We hide the row entirely when
        // `opts.vibrationSupported` is false so desktop players don't see
        // a control they can't act on. The Customize controls button is
        // unconditional — keyboard remap applies everywhere.
        const vibrationRow =
            opts.vibrationSupported !== false
                ? checkboxRow('vibration', settings.vibration !== false)
                : '';
        const remapRow = opts.onRemap
            ? `<div class="settings-row"><span>${t('customizeControls')}</span>` +
              `<button data-action="remap">${t('customizeControls')}</button></div>`
            : '';
        m.innerHTML = `
            <div class="settings-card">
                <h2>${t('settings')}</h2>
                ${sliderRow('masterVolume', settings.masterVolume)}
                ${sliderRow('sfxVolume', settings.sfxVolume)}
                ${sliderRow('musicVolume', settings.musicVolume)}
                ${checkboxRow('musicEnabled', settings.musicEnabled !== false)}

                ${checkboxRow('showFps', settings.showFps)}
                ${checkboxRow('screenShake', settings.screenShake)}
                ${checkboxRow('reducedMotion', settings.reducedMotion)}
                ${checkboxRow('colorblind', !!settings.colorblind)}
                ${checkboxRow('damageNumbers', settings.damageNumbers !== false)}
                ${checkboxRow('criticalFlash', settings.criticalFlash !== false)}
                ${vibrationRow}
                ${selectRow('locale', settings.locale, availableLocales())}
                ${selectRow('touchButtonScale', String(settings.touchButtonScale ?? 1), ['0.8', '1', '1.2'])}
                ${remapRow}
                <div class="settings-buttons">
                    <button class="danger" data-action="reset">${t('resetData')}</button>
                    <button data-action="close">${t('close')}</button>
                </div>
            </div>`;
        m.style.display = 'flex';
        m.addEventListener('input', handler);
        m.addEventListener('change', handler);
        m.addEventListener('click', buttonHandler);

        const self = this;
        function handler(e) {
            const key = e.target.dataset.key;
            if (!key) return;
            const val =
                e.target.type === 'checkbox'
                    ? e.target.checked
                    : e.target.type === 'range'
                      ? parseFloat(e.target.value)
                      : e.target.value;
            if (key === 'locale') {
                setLocale(val);
                self.onLocaleChanged();
            }
            if (key === 'colorblind') {
                document.body.classList.toggle('cb-mode', !!val);
            }
            // iter-14: touchButtonScale is exposed as a select with string
            // values ('0.8' / '1' / '1.2'); coerce back to number before
            // persisting so getTouchButtonScale's clamp works correctly.
            if (key === 'touchButtonScale') {
                const num = parseFloat(val);
                onChange(key, Number.isFinite(num) ? num : 1);
                return;
            }
            onChange(key, val);
        }
        function buttonHandler(e) {
            const a = e.target.dataset.action;
            if (a === 'close') {
                m.removeEventListener('input', handler);
                m.removeEventListener('change', handler);
                m.removeEventListener('click', buttonHandler);
                m.style.display = 'none';
                onClose();
            } else if (a === 'reset') {
                if (confirm(t('confirmReset'))) onReset();
            } else if (a === 'remap' && typeof opts.onRemap === 'function') {
                // iter-19: Customize controls. Settings panel stays open
                // behind the dialog so the user can return without
                // re-navigating.
                opts.onRemap();
            }
        }
    }

    hideSettings() {
        this.els.settingsMenu.style.display = 'none';
    }

    /**
     * iter-19: Customize controls dialog. Mounts on top of the settings
     * panel so closing the dialog returns to settings. Each row shows the
     * action label and the currently-bound key(s); the user clicks the row
     * (or focuses + presses Enter) to enter capture mode, then presses any
     * key to bind it. Captured keys are normalised through the `keymap`
     * module so the conflict-detect path matches what InputManager reads.
     *
     * Captures Esc as a binding when the user is in capture mode (so they
     * can rebind pause to a different key). Outside capture mode Esc
     * closes the dialog like the rest of the overlays.
     *
     * @param {object} keymap   the active keymap (caller owns persistence)
     * @param {(next:object)=>void} onSave
     * @param {()=>void} onClose
     */
    showRemap(keymap, onSave, onClose) {
        // Reuse the settings menu container as a host so we layer above any
        // open settings panel without spawning a new top-level overlay; the
        // settings panel itself stays mounted underneath.
        let host = document.getElementById('remapDialog');
        if (!host) {
            host = document.createElement('div');
            host.id = 'remapDialog';
            host.className = 'menu-screen';
            document.body.appendChild(host);
        }
        let working = cloneKeymap(keymap || DEFAULT_KEYMAP);
        let capturingAction = null;

        const render = () => {
            const conflicts = detectConflicts(working);
            const conflictKeys = new Set(conflicts.map((c) => c.key));
            const rows = KEYMAP_ACTIONS.map((action) => {
                const keys = working[action] || [];
                const isCapturing = capturingAction === action;
                const labels = keys.map((k) => keyLabel(k)).join(' / ') || '—';
                const row =
                    `<div class="remap-row${isCapturing ? ' capturing' : ''}" data-action="${action}" tabindex="0">` +
                    `<span class="remap-label">${t('remap_' + action) || action}</span>` +
                    `<span class="remap-keys${conflictKeys.has(keys[0]) ? ' conflict' : ''}">${
                        isCapturing ? t('pressAnyKey') : labels
                    }</span>` +
                    '</div>';
                return row;
            }).join('');
            const conflictMsg = conflicts.length
                ? `<div class="remap-conflicts">${t('keymapConflict')}: ${conflicts
                      .map((c) => `${keyLabel(c.key)} → ${c.actions.join(' / ')}`)
                      .join(', ')}</div>`
                : '';
            host.innerHTML = `
                <div class="settings-card remap-card">
                    <h2>${t('customizeControls')}</h2>
                    <div class="remap-hint">${t('remapHint')}</div>
                    ${rows}
                    ${conflictMsg}
                    <div class="settings-buttons">
                        <button data-action="reset-defaults">${t('resetDefaults')}</button>
                        <button data-action="cancel">${t('cancel')}</button>
                        <button data-action="save">${t('save')}</button>
                    </div>
                </div>`;
            host.style.display = 'flex';
        };

        const onClick = (e) => {
            const row = e.target.closest('.remap-row');
            if (row) {
                capturingAction = row.dataset.action;
                render();
                return;
            }
            const a = e.target.dataset?.action;
            if (a === 'cancel') {
                cleanup();
                onClose?.();
            } else if (a === 'save') {
                onSave?.(working);
                cleanup();
                onClose?.();
            } else if (a === 'reset-defaults') {
                working = cloneKeymap(DEFAULT_KEYMAP);
                capturingAction = null;
                render();
            }
        };

        const onKey = (e) => {
            if (!capturingAction) return;
            // Block the captured key from reaching gameplay handlers — we're
            // remapping, not playing.
            e.preventDefault();
            e.stopPropagation();
            const k = normaliseKey(e.key);
            if (!k) return;
            // Tab is reserved for focus navigation; refusing it lets the
            // user back out of capture mode without binding it.
            if (k === 'tab') {
                capturingAction = null;
                render();
                return;
            }
            working = bindKey(working, capturingAction, k, { replace: true });
            capturingAction = null;
            render();
        };

        const cleanup = () => {
            host.style.display = 'none';
            host.innerHTML = '';
            host.removeEventListener('click', onClick);
            window.removeEventListener('keydown', onKey, true);
        };

        host.addEventListener('click', onClick);
        // Capture phase so we receive the keydown before InputManager and
        // can swallow the binding press.
        window.addEventListener('keydown', onKey, true);
        render();
    }

    showGameOver(game) {
        this.hudInfo?.hide();
        const m = Math.floor(game.gameTime / 60)
            .toString()
            .padStart(2, '0');
        const s = Math.floor(game.gameTime % 60)
            .toString()
            .padStart(2, '0');
        this.els.finalTime.textContent = `${m}:${s}`;
        this.els.finalKills.textContent = game.kills;
        const victory = game.cleared && !game.endless;
        const title = document.getElementById('gameOverTitle');
        title.textContent = victory ? text('通关成功','Victory') : game.endless ? text('无尽挑战结束','Endless run over') : t('gameover');
        this.els.gameOver.classList.toggle('victory', !!victory);
        document.getElementById('deathInfo').textContent = victory ? '' : deathText(game.player.lastHit);
        const result = document.getElementById('endlessResult');
        result.hidden = !game.endless;
        if (game.endless) {
            const {round, kills} = game.endless;
            result.textContent = text(`已通关 · 无尽第 ${round} 轮 · 击败 ${kills} 位首领`,
                `Cleared · Endless wave ${round} · ${kills} bosses slain`);
        }
        this.els.finalLevel.textContent = game.player.level;

        // Render leaderboard under the run summary.
        if (this.els.highScoreList) {
            const rows = game.save.modeScores?.[game.chaos?'chaos':'classic']?.highScores || game.save.highScores || [];
            // Speedrun splits block (if applicable).
            let splitsHtml = '';
            if (game.speedrunMode && game.speedrunSplits?.length) {
                splitsHtml =
                    `<div class="splits"><div class="splits-head">${t('splits')}</div>` +
                    game.speedrunSplits
                        .map((sp) => {
                            const mm = Math.floor(sp.mark / 60)
                                .toString()
                                .padStart(2, '0');
                            const ss = Math.floor(sp.mark % 60)
                                .toString()
                                .padStart(2, '0');
                            const rs = (sp.realMs / 1000).toFixed(2);
                            return `<div class="split-row"><span>${mm}:${ss}</span><span>${rs}s</span></div>`;
                        })
                        .join('') +
                    '</div>';
            }
            if (!rows.length) {
                this.els.highScoreList.innerHTML =
                    splitsHtml + `<div class="hs-empty">${t('noHighScores')}</div>`;
            } else {
                this.els.highScoreList.innerHTML =
                    splitsHtml +
                    `<div class="hs-head"><span>#</span><span>${t('time')}</span><span>${t('level')}</span><span>${t('kills')}</span><span>${t('date')}</span></div>` +
                    rows
                        .map((r, i) => {
                            const mm = Math.floor(r.timeSurvived / 60)
                                .toString()
                                .padStart(2, '0');
                            const ss = Math.floor(r.timeSurvived % 60)
                                .toString()
                                .padStart(2, '0');
                            const d = new Date(r.date || 0);
                            const dstr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                            return `<div class="hs-row"><span>${i + 1}</span><span>${mm}:${ss}</span><span>${r.level}</span><span>${r.kills}</span><span>${dstr}</span></div>`;
                        })
                        .join('');
            }
        }

        // Daily mode: render a "Share" button that copies a Wordle-style
        // result string to the clipboard. Inserted inline above the regular
        // retry/menu row so the share is the first call to action.
        if (game.dailyMode && game.dailyChallenge) {
            const card = this.els.gameOver.querySelector('.gameover');
            if (card && !card.querySelector('.daily-share-row')) {
                const wrap = document.createElement('div');
                wrap.className = 'daily-share-row';
                wrap.innerHTML = `<button id="btnShareDaily" class="btn ghost">${t('shareDaily')}</button><pre id="dailyShareText" class="share-preview" hidden></pre>`;
                // Insert before the .btn-row.
                const before = card.querySelector('.btn-row');
                if (before) card.insertBefore(wrap, before);
                else card.appendChild(wrap);
            }
            const btn = this.els.gameOver.querySelector('#btnShareDaily');
            const pre = this.els.gameOver.querySelector('#dailyShareText');
            const entry = {
                date: game.dailyChallenge.date,
                stage: game.stageId,
                timeSurvived: game.gameTime,
                kills: game.kills,
                level: game.player?.level || 1,
                won: !!game.run?.bossesDefeated?.void_lord
            };
            btn?.addEventListener('click', async () => {
                const text = buildShareText(entry);
                if (pre) {
                    pre.textContent = text;
                    pre.hidden = false;
                }
                try {
                    await navigator.clipboard?.writeText?.(text);
                    btn.textContent = t('copied');
                    setTimeout(() => (btn.textContent = t('shareDaily')), 2000);
                } catch {
                    // Fall back to selecting the preview text so the user can
                    // copy manually; clipboard write is blocked in some
                    // sandboxed iframe environments.
                    btn.textContent = t('copyManual');
                }
            });
        } else {
            // Non-daily run: strip a stale share row if any.
            const stale = this.els.gameOver.querySelector('.daily-share-row');
            stale?.remove();
        }

        this.els.gameOver.style.display = 'flex';
    }

    hideGameOver() {
        this.els.gameOver.style.display = 'none';
    }
    hideStart() {
        this.els.startScreen.style.display = 'none';
    }
    showStart() {
        this.els.startScreen.style.display = 'flex';
        this.game.home?.();
        document.getElementById('eventTag').textContent='';
    }
}

function buildUpgradePool(player) {
    // Two tiers: live (selectable) upgrades first, then "maxed" cards as a
    // visible reminder of mastery. The level-up screen still prefers `live`,
    // so the player rarely sees a maxed card unless their build is full.
    const live = [];
    const maxed = [];
    for (const weapon of Object.values(WEAPONS)) {
        const existing = player.weapons.find((w) => w.id === weapon.id);
        if (existing) {
            if (existing.level < CONFIG.WEAPON_MAX_LEVEL) {
                live.push({ type: 'weapon', data: weapon });
            } else {
                maxed.push({ type: 'weapon', data: weapon });
            }
        } else if (player.weapons.length < CONFIG.MAX_WEAPONS) {
            live.push({ type: 'weapon', data: weapon });
        }
    }
    for (const passive of Object.values(PASSIVES)) {
        const existing = player.passives[passive.id];
        if (!existing) {
            if (Object.keys(player.passives).length < CONFIG.MAX_PASSIVES) {
                live.push({ type: 'passive', data: passive });
            }
        } else if (existing.count < CONFIG.PASSIVE_MAX_STACK) {
            live.push({ type: 'passive', data: passive });
        } else {
            maxed.push({ type: 'passive', data: passive });
        }
    }
    return live.concat(maxed);
}

function isUpgradeLive(player, up) {
    if (up.type === 'weapon') {
        const existing = player.weapons.find((w) => w.id === up.data.id);
        return !existing || existing.level < CONFIG.WEAPON_MAX_LEVEL;
    }
    const existing = player.passives[up.data.id];
    return !existing || existing.count < CONFIG.PASSIVE_MAX_STACK;
}

function pickN(arr, n) {
    const out = [];
    const copy = arr.slice();
    while (out.length < n && copy.length) {
        const i = Math.floor(Math.random() * copy.length);
        out.push(copy.splice(i, 1)[0]);
    }
    return out;
}

function sliderRow(key, value) {
    return `
        <label class="settings-row">
            <span>${t(key)}</span>
            <input type="range" min="0" max="1" step="0.05" value="${value}" data-key="${key}">
            <output>${Math.round(value * 100)}%</output>
        </label>`;
}

function selectRow(key, value, values) {
    return `
        <label class="settings-row">
            <span>${t(key)}</span>
            <select data-key="${key}">
                ${values
                    .map((v) => {
                        const optKey = `${key}_${v}`;
                        const optLabel = t(optKey) !== optKey ? t(optKey) : v;
                        return `<option value="${v}" ${v === value ? 'selected' : ''}>${optLabel}</option>`;
                    })
                    .join('')}
            </select>
        </label>`;
}

function checkboxRow(key, value) {
    return `
        <label class="settings-row">
            <span>${t(key)}</span>
            <input type="checkbox" data-key="${key}" ${value ? 'checked' : ''}>
        </label>`;
}

// Expose catalogue count for badges / tests.
export function totalAchievements() {
    return ACHIEVEMENTS.length;
}
