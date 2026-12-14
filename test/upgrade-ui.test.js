import test from 'node:test';
import assert from 'node:assert/strict';
import { Weapon } from '../src/weapons.js';
import { Player } from '../src/entities.js';
import { WEAPONS, PASSIVES, BOSS_SKILLS } from '../src/data.js';
import { hudDetails } from '../src/hud-info.js';
import { t } from '../src/i18n.js';
import { loadSave, saveSave, resetSave } from '../src/storage.js';

test('weapon tooltips use the current stats, including acquisition of a damage passive', () => {
    const p = new Player(0, 0);
    const w = new Weapon(WEAPONS.WHIP);
    p.weapons.push(w);
    assert.match(hudDetails(p, 'weapon:whip').lines[1], /20 .*1\.5s/);
    p.addPassive(PASSIVES.MIGHT);
    assert.match(hudDetails(p, 'weapon:whip').lines[1], /22 .*1\.5s/);
    w.level = 5;
    assert.ok(hudDetails(p, 'weapon:whip').title.includes(t('weapon_whip_evolve')));
});

test('synergy tooltips show the missing piece, then both active tiers', () => {
    const p = new Player(0, 0);
    p.weapons.push(new Weapon(WEAPONS.WHIP), new Weapon(WEAPONS.MINE));
    const first = hudDetails(p, 'synergy:burst_trap');
    assert.equal(first.tag, '2/3');
    assert.ok(first.lines[2].includes(t('weapon_axe_name')));
    p.weapons.push(new Weapon(WEAPONS.AXE));
    const complete = hudDetails(p, 'synergy:burst_trap');
    assert.equal(complete.tag, '3/3');
    assert.ok(complete.lines.slice(0, 2).every((line) => line.startsWith('✓')));
});

test('all passive and boss icons have descriptions, with stacks labelled per level', () => {
    const p = new Player(0, 0);
    for (const def of Object.values(PASSIVES)) {
        p.addPassive(def);
        p.addPassive(def);
        const info = hudDetails(p, `${def.riskReward ? 'pact' : 'stat'}:${def.id}`);
        assert.equal(info.tag, '×2/5');
        assert.ok(info.lines[0].startsWith(t('perStack')));
        assert.ok(!info.lines[0].includes('passive_'));
    }
    for (const { id } of Object.values(BOSS_SKILLS)) {
        const info = hudDetails(p, `skill:${id}`);
        assert.ok(!info.lines.join('').includes('boss_'));
    }
});

test('preview tutorial status is saved independently from the general tutorial', () => {
    resetSave();
    const save = loadSave();
    assert.equal(save.flags.weaponPreviewSeen, false);
    save.flags.weaponPreviewSeen = true;
    saveSave(save);
    assert.equal(loadSave().flags.weaponPreviewSeen, true);
    assert.equal(loadSave().flags.tutorialDone, false);
    resetSave();
});
