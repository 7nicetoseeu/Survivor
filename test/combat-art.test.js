import test from 'node:test';
import assert from 'node:assert/strict';
import { Weapon } from '../src/weapons.js';
import { Player, Enemy } from '../src/entities.js';
import { ENEMIES, WEAPONS } from '../src/data.js';
import { EffectLayer } from '../src/effects.js';

function setup(def, level, positions) {
    const player = new Player(1000, 800);
    const weapon = new Weapon(def);
    weapon.level = level;
    const game = {
        player,
        enemies: positions.map(([x, y]) => new Enemy(player.x + x, player.y + y, ENEMIES.ZOMBIE, 20, 1)),
        effects: new EffectLayer(),
        audio: { shoot() {}, explosion() {} },
        createParticles() {}, createFloatingText() {}, shake() {}
    };
    return { player, weapon, game, events: game.effects.attacks.events };
}

test('whip snapshots only actual contacts and fades without dealing a second hit', () => {
    const { weapon, player, game } = setup(WEAPONS.WHIP, 1, [[90, 40], [-90, -40], [91, 0], [0, 41]]);
    weapon.update(0.01, player, game);
    assert.deepEqual(weapon.swing.hits, [{ x: 90, y: 40 }, { x: -90, y: -40 }]);
    assert.equal(weapon.swing.range, weapon.getRange(player));
    player.x += 50;
    game.enemies[0].x += 12;
    assert.equal(weapon.swing.x, 1000);
    assert.equal(weapon.swing.hits[0].x, 90);
    weapon.update(0.31, player, game);
    assert.equal(weapon.swing, null);
    assert.deepEqual(game.enemies.map((e) => e.maxHp - e.hp), [20, 20, 0, 0]);
});

test('whip misses still draw a lash, while evolution draws a full radial sweep', () => {
    const { weapon, player, game, events } = setup(WEAPONS.WHIP, 1, [[0, 80]]);
    weapon.fire(player, game);
    assert.deepEqual(weapon.swing.hits, []);
    weapon.level = 5;
    weapon.fire(player, game);
    assert.equal(events[0].kind, 'sweep');
    assert.equal(events[0].target, weapon.getRange(player));
    assert.ok(game.enemies[0].hp < game.enemies[0].maxHp);
});

test('chain lightning ends at the enemies that took damage', () => {
    const { weapon, player, game, events } = setup(WEAPONS.LIGHTNING, 3, [[40, 0], [80, 20], [105, -35]]);
    weapon.fire(player, game);
    assert.equal(events.length, 3);
    for (const e of game.enemies) {
        assert.ok(e.hp < e.maxHp);
        assert.ok(events.some((b) => b.kind === 'bolt' && b.x + b.target.x === e.x && b.y + b.target.y === e.y));
    }
    game.effects.update(0.25);
    assert.equal(events.length, 0);
});

test('evolved drain tethers the closest two targets and releases them between ticks', () => {
    const { weapon, player, game, events } = setup(WEAPONS.SOUL_DRAIN, 5, [[120, 15], [-80, 3], [60, 2]]);
    weapon.fire(player, game);
    assert.deepEqual(events.map((e) => e.target), [game.enemies[2], game.enemies[1]]);
    game.effects.update(weapon.getCooldown(player));
    assert.equal(events.length, 0);
});

test('both frost rings use the radius and position of their own damage pulse', () => {
    const { weapon, player, game, events } = setup(WEAPONS.FROST_NOVA, 5, [[70, 0]]);
    weapon.fire(player, game);
    const range = weapon.getRange(player);
    assert.equal(events[0].target, range);
    assert.equal(events[0].x, 1000);
    player.x += 20;
    game.effects.update(0.4);
    assert.equal(events.length, 1);
    assert.equal(events[0].kind, 'frost');
    assert.equal(events[0].x, 1020);
    assert.equal(events[0].target, range);
});

test('cluster mines show each blast only when its fuse expires', () => {
    const { weapon, player, game, events } = setup(WEAPONS.MINE, 5, []);
    weapon.fire(player, game);
    assert.equal(game.mines.length, 2);
    for (const m of game.mines) m.update(0.3, game);
    assert.equal(events.length, 0);
    for (const m of game.mines) m.update(1, game);
    assert.deepEqual(events.map((e) => [e.x, e.y, e.target]), game.mines.map((m) => [m.x, m.y, m.radius]));
});

test('a paused world freezes the first ring and delays the second frost hit', () => {
    const { weapon, player, game, events } = setup(WEAPONS.FROST_NOVA, 5, [[70, 0]]);
    weapon.fire(player, game);
    const hp = game.enemies[0].hp;
    game.effects.update(1.95, undefined, true);
    assert.equal(events[0].age, 0);
    assert.equal(game.enemies[0].hp, hp);
    game.effects.update(0.4);
    assert.ok(game.enemies[0].hp < hp);
});
