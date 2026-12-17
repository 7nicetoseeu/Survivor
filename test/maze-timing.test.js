import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/main.js';
import { GameState } from '../src/config.js';
import { Player } from '../src/entities.js';
import { EffectLayer } from '../src/effects.js';
import { EventDirector } from '../src/events.js';

function fixture(reduced = false) {
    const noop = () => {};
    const g = Object.assign(Object.create(Game.prototype), {
        state: GameState.PLAYING, lastTime: 0, gameTime: 60, player: new Player(1200,800),
        camera: {}, input: {}, effects: new EffectLayer(), events: new EventDirector(),
        enemies: [], audio: {levelUp:noop}, createParticles:noop,
        fpsMeter: {tick:noop}, ui: {setFps:noop}, save: {settings:{}},
        _reducedMotion: () => reduced, render:noop, _scheduleFrame:noop,
        update(dt) { this.gameTime += dt; this.events.tick(this,dt); }
    });
    g.events.nextAt = 180;
    g.events.start(g,'maze');
    return g;
}

test('wall construction freezes both clocks briefly and never stalls attacks for the whole maze', () => {
    const g = fixture();
    let delayed = 0, emitted = 0, peak = 0;
    for (let i=1; i<=10; i++) g._frame(i*25);
    assert.equal(g.gameTime,60);
    assert.ok(g.events.build > 0);
    g.state = GameState.LEVEL_UP;
    const before = g.events.build;
    g._frame(275);
    assert.equal(g.events.build,before);
    g.state = GameState.PLAYING;
    for (let i=12; i<=2420; i++) {
        if (i%5 === 0 && g.gameTime < 118) {
            g.effects.attacks.emit('sweep',g.player,126,0.31);
            g.effects.schedule(0.4,()=>{
                delayed++;
                g.effects.attacks.emit('frost',g.player,180,0.36);
            });
            emitted++;
        }
        g._frame(i*25);
        peak = Math.max(peak,g.effects.attacks.events.length);
        if (i===60) {
            assert.equal(g.events.build,0);
            assert.ok(delayed>0);
        }
        if (i===2390) {
            assert.equal(g.events.current.id,'maze');
            assert.equal(g.effects.attacks.events.length,0);
            assert.equal(g.effects.delays.length,0);
        }
    }
    assert.ok(peak<=7);
    assert.equal(delayed,emitted);
    assert.equal(g.events.current,null);
});

test('reduced motion skips maze build and immediately advances the combat clock', () => {
    const g=fixture(true);
    g._frame(25);
    assert.equal(g.gameTime,60.025);
    assert.equal(g.events.build,0);
});

test('portrait camera clamps to arena and event clearing uses the visible battlefield', () => {
    const g=fixture();
    g.canvas={width:800,height:960};
    g.player.x=2380;g.player.y=1580;g._updateCamera();
    assert.deepEqual([g.camera.worldX,g.camera.worldY],[1600,640]);
    g.player.x=1200;g.player.y=800;
    g.enemies=[{x:1200,y:350,hp:10,size:12},{x:1650,y:800,hp:10,size:12}];
    g.events.finish(g);
    assert.deepEqual(g.enemies.map(e=>e.hp),[0,10]);
});
