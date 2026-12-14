import test from 'node:test';
import assert from 'node:assert/strict';
import { Player, Enemy } from '../src/entities.js';
import { Weapon } from '../src/weapons.js';
import { ENEMIES, WEAPONS, PASSIVES } from '../src/data.js';
import { SpatialHash } from '../src/spatial-hash.js';
import { area } from '../src/powers.js';
import { hudDetails } from '../src/hud-info.js';

function setup() {
    const player = new Player(0, 0);
    player.hp = 10;
    const enemy = new Enemy(20, 0, ENEMIES.ZOMBIE, 20, 1);
    const game = {
        player, enemies: [enemy], spatial: new SpatialHash(64),
        audio: { shoot() {} }, createFloatingText() {}
    };
    game.spatial.insert(enemy);
    return { game, player, enemy };
}

test('life leech rolls per hit, starts at 2% and adds two points per stack', t => {
    const { game, player, enemy } = setup();
    const rng = t.mock.method(Math, 'random', () => 0.02);
    enemy.takeDamage(20, game);
    assert.equal(rng.mock.callCount(), 0);
    player.addPassive(PASSIVES.LIFE_LEECH);
    enemy.takeDamage(20, game);
    assert.equal(player.hp, 10);
    player.addPassive(PASSIVES.LIFE_LEECH);
    enemy.takeDamage(20, game);
    assert.equal(player.hp, 20);
    for (let i = 0; i < 5; i++) player.addPassive(PASSIVES.LIFE_LEECH);
    assert.equal(player.getLifeLeechChance(), 0.1);
    player.bonus.life_leech = { def: PASSIVES.LIFE_LEECH, count: 1 };
    assert.equal(player.getLifeLeechChance(), 0.12);
    for (const key of ['hp', 'stat:life_leech']) {
        assert.match(hudDetails(player, key).lines.join(' '), /12%/);
    }
});

test('only HP removed after mitigation counts, never overkill, dead targets or event clears', t => {
    const { game, player, enemy } = setup();
    player.addPassive(PASSIVES.LIFE_LEECH);
    const rng = t.mock.method(Math, 'random', () => 0);
    const golem = new Enemy(10, 0, ENEMIES.GOLEM, 1, 1);
    golem.takeDamage(40, game);
    assert.equal(player.hp, 20);
    enemy.hp = 5;
    enemy.takeDamage(400, game);
    enemy.takeDamage(400, game);
    golem.hp = 0;
    golem.takeDamage(30, game);
    assert.equal(player.hp, 22.5);
    assert.equal(rng.mock.callCount(), 2);
});

test('area hits roll for each target and respect healing modifiers and max HP', t => {
    const { game, player } = setup();
    player.addPassive(PASSIVES.LIFE_LEECH);
    const rolls = [0.5, 0.01, 0.01, 0.01];
    t.mock.method(Math, 'random', () => rolls.shift());
    game.spatial.insert(new Enemy(30, 0, ENEMIES.ZOMBIE, 20, 1));
    area(game, player, 50, 40);
    assert.equal(player.hp, 30);
    player.blessing = 'life';
    area(game, player, 50, 40);
    assert.equal(player.hp, 50);
    player.hp = 98;
    rolls.push(0);
    area(game, player, 50, 40);
    assert.equal(player.hp, 100);
});

test('whip crit leeches half of the final hit and healing lightning cannot recurse', t => {
    const { player, game, enemy } = setup();
    player.addPassive(PASSIVES.LIFE_LEECH);
    t.mock.method(Math, 'random', () => 0);
    t.mock.method(player, 'getCritChance', () => 1);
    new Weapon(WEAPONS.WHIP).fire(player, game);
    assert.equal(player.hp, 30);
    t.mock.method(player, 'getSynergyState', () => ({homing_utility: {tier:3}}));
    const before = enemy.hp;
    enemy.takeDamage(20, game);
    assert.equal(before - enemy.hp, 20 + 18 * player.getDamageMult());
    assert.equal(player.hp, 30 + (before - enemy.hp) / 2);
});
