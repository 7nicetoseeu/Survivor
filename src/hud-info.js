import {mutationName, extras, skillName, skillDesc} from './run-rules.js';
import { t, getLocale } from './i18n.js';
import { CONFIG, GameState } from './config.js';
import { SYNERGIES } from './data.js';

const weaponName = (id) => t(`weapon_${id}_name`);
const format = (n) => Number(n.toFixed(2));

// Compute descriptions only for the hovered item. Numeric stats come from the
// same player/weapon getters as the attacks, before critical or target bonuses.
export function hudDetails(p, key) {
    const [kind, id] = key.split(':');
    const leechLine = () => `${t('lifeLeechChance')}  ${format(p.getLifeLeechChance() * 100)}%`;
    if (kind === 'hp') return {
        title: t('hp'), tag: `${Math.ceil(p.hp)} / ${Math.ceil(p.maxHp)}`,
        lines: [`${t('hudRegen')}  +${format(p._passiveSum('hpRegen'))}/s   ·   ${t('hudArmor')}  ${p.getArmor()}`,
            ...(p.getLifeLeechChance() > 0 ? [leechLine()] : [])]
    };
    if (kind === 'weapon') {
        const w = p.weapons.find((item) => item.id === id);
        const name = weaponName(id);
        const title = w.isEvolved() ? `${name} · ${t(`weapon_${id}_evolve`)}` : name;
        const lines = [t(`weapon_${id}_desc`)];
        const stats = [`${t('hudHit')} ${format(w.getDamage(p))}`];
        if (w.def.type !== 'orbit') stats.push(`${t('hudInterval')} ${format(w.getCooldown(p))}s`);
        lines.push(stats.join('  ·  '));
        if(w.mutation!=null)lines.push(`◆ Lv.3 · ${mutationName(id,w.mutation)}`);
        const cat = w.def.category;
        if (SYNERGIES[cat]) lines.push(`${t(`synergy_${cat}_name`)}  ${p.getSynergyState()[cat].count}/3`);
        return { title, tag: `Lv.${w.level}/${CONFIG.WEAPON_MAX_LEVEL}`, lines };
    }
    if (kind === 'synergy') {
        const { tier } = p.getSynergyState()[id];
        const parts = SYNERGIES[id].weapons;
        const owned = (part) => p.weapons.some((w) => w.id === part);
        const lines = [2, 3].map((n) => {
            const prefix = n <= tier ? '✓' : t('hudNext');
            return `${prefix} ${t(`synergy_${id}_t${n}_name`)} · ${t(`synergy_${id}_t${n}_desc`)}`;
        });
        const names = parts.filter((part) => tier === 3 || !owned(part)).map(weaponName);
        lines.push(`${t(tier === 3 ? 'hudPieces' : 'hudMissing')} · ${names.join(' / ')}`);
        return { title: t(`synergy_${id}_name`), tag: `${tier}/3`, lines };
    }
    if (kind === 'skill') return {
        title: skillName(id), tag: t('skillLabel'),
        lines: [skillDesc(id), t(`boss_${extras[id]?.source||id}_name`)]
    };
    const passive = p.passives[id];
    return {
        title: t(`passive_${id}_name`), tag: `×${passive.count}/${CONFIG.PASSIVE_MAX_STACK}`,
        lines: [`${t('perStack')} · ${t(`passive_${id}_desc`)}`,
            ...(id === 'life_leech' ? [leechLine()] : [])]
    };
}

export class HudInfo {
    constructor(game) {
        this.game = game;
        this.tip = document.createElement('div');
        this.tip.id = 'hudInfo';
        this.tip.hidden = true;
        this.tip.setAttribute('role', 'tooltip');
        document.body.appendChild(this.tip);
        this.bind(document.querySelector('[data-hud="hp"]'));
        window.addEventListener('resize', () => this.hide());
        window.addEventListener('blur', () => this.hide());
        document.addEventListener('pointerdown', (e) => {
            if (!this.anchor?.contains(e.target)) this.hide();
        });
    }
    bind(node) {
        node.addEventListener('pointerenter', () => this.show(node));
        node.addEventListener('pointerleave', (e) => {
            if (e.pointerType !== 'touch' && this.anchor === node) this.hide();
        });
        node.addEventListener('focus', () => this.show(node));
        node.addEventListener('blur', () => { if (this.anchor === node) this.hide(); });
        node.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hide(); });
    }
    show(node) {
        if (!this.game.player || this.game.state !== GameState.PLAYING || this.game.arrival) return;
        this.hide();
        this.anchor = node;
        const key = node.dataset.hud;
        const info = hudDetails(this.game.player, key);
        node.setAttribute('aria-describedby', this.tip.id);
        this.tip.dataset.kind = key.split(':')[0];
        this.tip.innerHTML = `<header><strong>${info.title}</strong><b>${info.tag}</b></header>` +
            info.lines.map((line) => `<p>${line}</p>`).join('');
        this.tip.hidden = false;
        const box = node.getBoundingClientRect();
        const { offsetWidth: w, offsetHeight: h } = this.tip;
        this.tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, box.left + (box.width - w) / 2))}px`;
        this.tip.style.top = `${Math.max(8, box.top - h - 12)}px`;
    }
    hide() {
        this.anchor?.removeAttribute('aria-describedby');
        this.anchor = null;
        this.tip.hidden = true;
    }
    update(els, p) {
        if (this.anchor && (this.game.state !== GameState.PLAYING || this.game.arrival)) this.hide();
        const key = [getLocale(), p.getLifeLeechChance(), ...p.weapons.map((w) => w.id + w.level + (w.mutation??'')),
            ...Object.values(p.passives).map((item) => item.def.id + item.count),
            ...p.bossSkills.map((skill) => skill.def.id)].join('|');
        if (key === this.key) {
            if (this.anchor?.dataset.hud === 'hp') {
                this.tip.querySelector('b').textContent = `${Math.ceil(p.hp)} / ${Math.ceil(p.maxHp)}`;
            }
            return;
        }
        this.key = key;
        this.hide();
        els.weaponIcons.replaceChildren();
        els.passiveIcons.replaceChildren();
        const add = (kind, id, icon, badge, style, label) => {
            const chip = document.createElement('div');
            chip.className = `chip active ${style}`;
            chip.tabIndex = 0;
            chip.dataset.hud = `${kind}:${id}`;
            chip.setAttribute('role', 'listitem');
            chip.setAttribute('aria-label', `${label} ${badge}`);
            chip.innerHTML = `${icon}<span class="chip-lvl">${badge}</span>`;
            this.bind(chip);
            (kind === 'weapon' ? els.weaponIcons : els.passiveIcons).appendChild(chip);
        };
        for (const w of p.weapons) {
            const style = w.isEvolved() ? 'evolved' : w.level >= CONFIG.WEAPON_MAX_LEVEL ? 'maxed' : '';
            add('weapon', w.id, w.icon, w.level, style+(w.mutation!=null?' mutated':''), weaponName(w.id));
        }
        for (const { def, count } of Object.values(p.passives)) {
            add(def.riskReward ? 'pact' : 'stat', def.id, def.icon, count,
                count >= CONFIG.PASSIVE_MAX_STACK ? 'maxed' : '', t(`passive_${def.id}_name`));
        }
        for (const [id, st] of Object.entries(p.getSynergyState())) {
            if (st.tier < 2) continue;
            add('synergy', id, SYNERGIES[id].icon, `${st.count}/3`,
                `syn-chip ${st.tier >= 3 ? 'syn-gold' : 'syn-silver'}`, t(`synergy_${id}_name`));
        }
        for (const { def } of p.bossSkills) {
            add('skill', def.id, def.icon, '★', 'boss-skill-chip', skillName(def.id));
        }
    }
}
