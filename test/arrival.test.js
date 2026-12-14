import test from 'node:test';
import assert from 'node:assert/strict';
import { forecast, updateWarning } from '../src/arrival.js';
import { getBossesFor } from '../src/stages.js';
import { Game } from '../src/main.js';
import { GameState } from '../src/config.js';
import { BOSSES, ELITES } from '../src/data.js';
import { bossColors } from '../src/portraits.js';

const forest = getBossesFor('forest');

test('forecast follows the next spawn, including map replacements and daily offsets', () => {
    assert.equal(forecast(forest, 0).clock, '05:00');
    assert.equal(forecast(getBossesFor('crypt'), 60).clock, '03:00');
    const ice = forecast(getBossesFor('tundra'), 570);
    assert.equal(ice.boss.id, 'ice_queen');
    assert.equal(ice.clock, '00:30');
    const daily = Game.prototype._applyDailyBossOffset.call(
        { dailyMode: true, dailyChallenge: { bossOffset: -23 } }, forest
    );
    assert.equal(forecast(daily, 240).clock, '00:37');
    assert.equal(forecast(forest, 299.99).clock, '00:01');
    assert.equal(forecast(forest, 300).boss.id, 'necromancer');
    assert.equal(forecast(forest, 450).boss.id, 'void_lord');
    assert.equal(forecast(forest, 720), null);
});

test('pressure grows within each interval, then resets on arrival', () => {
    assert.ok(forecast(forest, 60).pressure < forecast(forest, 120).pressure);
    assert.ok(forecast(forest, 299).pressure > 0.99);
    assert.equal(forecast(forest, 300).pressure, 0);
    assert.equal(forecast(forest, 300).alertAge, Infinity);
    for (const time of [60, 120, 180, 240, 270, 290]) {
        assert.equal(forecast(forest, time).alertAge, 0);
    }
});

test('countdown announcements keep the heartbeat channel free for low HP', () => {
    const beats = [], announcements = [];
    const game = {
        stageBosses: forest,
        audio: { tone: () => beats.push(game.gameTime) },
        _announce: (text) => announcements.push(text)
    };
    for (const second of [60, 120, 180, 240, 270, 290, 291, 295, 299, 300]) {
        game.gameTime = second + 0.005;
        updateWarning(game, second - 0.015);
        game.gameTime += 0.02;
        updateWarning(game, second + 0.005);
    }
    assert.equal(beats.length, 0);
    assert.equal(announcements.length, 6);
    assert.match(announcements[0], /04:00/);
});

test('every boss and elite has an entrance palette', () => {
    for (const b of [...Object.values(BOSSES), ...Object.values(ELITES)]) {
        assert.match(bossColors[b.id], /^#[a-f0-9]{6}$/i);
    }
});

test('cut-in freezes simulation, stops on pause and excludes its time from run clocks', () => {
    let steps = 0;
    const g = {
        state: GameState.PLAYING, lastTime: 1000, speedrunStart: 200, _runStartWallClock: 210,
        arrival: { age: 0, duration: 0.05 }, input: {}, effects: { update() {} },
        fpsMeter: { tick() {} }, ui: { setFps() {} }, save: { settings: {} },
        update() { steps++; }, render() {}, _scheduleFrame() {}
    };
    Game.prototype._frame.call(g, 1025);
    g.state = GameState.PAUSED;
    Game.prototype._frame.call(g, 1100);
    assert.equal(g.arrival.age, 0.025);
    g.state = GameState.PLAYING;
    g.lastTime = 1100;
    Game.prototype._frame.call(g, 1125);
    assert.equal(g.arrival, null);
    assert.equal(g.speedrunStart, 250);
    assert.equal(g._runStartWallClock, 260);
    assert.equal(steps, 0);
    Game.prototype._frame.call(g, 1140);
    assert.equal(steps, 1);
});
