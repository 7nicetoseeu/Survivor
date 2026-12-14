import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/main.js';
import { Enemy, Player } from '../src/entities.js';
import { GameState, CONFIG } from '../src/config.js';
import { BOSSES, ENEMIES } from '../src/data.js';
import { EventDirector } from '../src/events.js';
import { enterEndless, updateEndless } from '../src/endless.js';
import { SpatialHash } from '../src/spatial-hash.js';

const noop = () => {};
function fixture() {
    const game = Object.create(Game.prototype);
    return Object.assign(game, {
        gameTime:899.99, state:GameState.PLAYING, player:new Player(1200,800),
        kills:0, enemies:[], enemyProjectiles:[], telegraphs:[], _runStartWallClock:0,
        save:{settings:{}}, spatial:new SpatialHash(64), run:{bossesDefeated:{}}, rewardQueue:[],
        createParticles:noop, _announce:noop, _scheduleFrame:noop,
        audio:{stopMusic:noop, achievement:noop, startMusic:noop, bossSpawn:noop, bossWarn:noop},
        ui:{updateHud:noop,showCheckpoint(g,fn){g.choose=fn;}}
    });
}

test('15:00 stops the world and banks a clear once, without killing the player', () => {
    const g = fixture();
    let finishes = 0;
    g.gameOver = () => {g.state=GameState.GAMEOVER;finishes++;};
    g.update(.05);
    assert.equal(g.state,GameState.CHECKPOINT);
    assert.equal(g.gameTime,900);
    g.update(4);
    assert.equal(g.gameTime,900);
    assert.equal(finishes,0);
    g.choose(false); g.choose(true);
    assert.equal(finishes,1);
    assert.ok(g.cleared && !g.player.dead && !g.endless);
});

test('continuing preserves build, HP, level and replaces stale boss attacks without rewards', () => {
    const g=fixture(), p=g.player;
    p.hp=23;p.level=30;p.blessing='glass';p.weapons.push({id:'whip',level:5});
    g.enemies=[new Enemy(320,220,BOSSES.REAPER,1,1),new Enemy(130,680,ENEMIES.BAT,1,1)];
    g.enemyProjectiles.push({});g.telegraphs.push({});
    g.update(.02);g.choose(true);g.choose(false);
    assert.equal(g.state,GameState.PLAYING);
    assert.equal(g.player,p);
    assert.deepEqual([p.hp,p.level,p.blessing,p.weapons[0].level],[23,30,'glass',5]);
    assert.deepEqual([g.telegraphs.length,g.enemyProjectiles.length,g.kills,g.enemies.length],[0,0,0,3]);
    assert.equal(g.enemies.filter(e=>e.boss).length,2);
});

test('three pairs then triples, one transition per wipe, no XP, powers or normal boss records', () => {
    const g=fixture();g.gameTime=900;enterEndless(g);
    let previous=null;
    for (const n of [2,2,2,3,3]) {
        const wave=g.endless.bosses;
        assert.equal(wave.length,n);assert.equal(new Set(wave.map(e=>e.id)).size,n);
        if(previous) {
            assert.ok(Math.min(...wave.map(e=>e.hp))>Math.max(...previous.map(e=>e.maxHp)));
            assert.ok(wave[0].damage>previous[0].damage && wave[0].speed>previous[0].speed);
            assert.ok(wave[0].skillDamage>previous[0].skillDamage && wave[0].abilityInterval<previous[0].abilityInterval);
        }
        wave[0].hp=0;g._updateEnemies(0,1,1);updateEndless(g);
        assert.equal(g.endless.bosses,wave);
        for(const boss of wave)boss.hp=0;
        g._updateEnemies(0,1,1);updateEndless(g);
        previous=wave;
    }
    assert.deepEqual([g.endless.round,g.endless.kills,g.kills],[6,12,12]);
    assert.deepEqual(g.rewardQueue,[]);assert.deepEqual(g.run.bossesDefeated,{});
});

test('bosses start separated even at corners and enrage on simulated time',()=>{
    for (const x of [20,CONFIG.ARENA_WIDTH-20])for(const y of [20,CONFIG.ARENA_HEIGHT-20]){
        const g=fixture();Object.assign(g.player,{x,y});enterEndless(g);
        g.endless.round=3;g.enemies=[];updateEndless(g);
        for (const e of g.enemies) {
            assert.ok(e.x>=e.size && e.x<=CONFIG.ARENA_WIDTH-e.size);
            assert.ok(e.y>=e.size && e.y<=CONFIG.ARENA_HEIGHT-e.size);
            assert.ok(Math.hypot(e.x-x,e.y-y)>300);
            for (const q of g.enemies) if(q!==e)assert.ok(Math.hypot(e.x-q.x,e.y-q.y)>e.size+q.size);
        }
        const boss=g.enemies[0], damage=boss.damage;
        g.gameTime+=11.9;updateEndless(g);assert.equal(boss.damage,damage);
        g.gameTime+=.2;updateEndless(g);assert.ok(boss.damage>damage);assert.equal(g.endless.rage,1);
    }
});

test('endless challenge reserves all boss slots even if a chest is next in the chaos deck',()=>{
    const g=fixture(), ev = new EventDirector();
    g.gameTime=895;ev.nextAt=900;ev.deck=['siege','chest'];ev.tick(g,.01);
    assert.equal(ev.next,'siege');
    g.gameTime=900;enterEndless(g);ev.tick(g,.01);
    assert.equal(ev.current.id,'siege');assert.equal(g.enemies.filter(e=>e.boss).length,2);
});

test('the last warp completes before the first endless wave spawns',()=>{
    const g = fixture();
    g.events = new EventDirector();
    g.events.start(g,'warp',840);
    Object.assign(g.events.current,{pulse:5,target:{x:90,y:90}});
    g.events.nextAt=900;
    g.events.next='night';
    g.camera={};g.gameTime=900;
    enterEndless(g);
    assert.equal(g.events.current.id,'night');
    assert.equal(g.player.x,90);
    for(const boss of g.endless.bosses) assert.ok(Math.abs(Math.hypot(boss.x-90,boss.y-90)-335)<0.001);
});

test('rage persists between rounds and contact and skill damage escalate together',()=>{
    const g=fixture();g.gameTime=900;enterEndless(g);
    g.gameTime=924;updateEndless(g);
    const old=g.enemies[0];
    assert.equal(old.damage, Math.round(36 * 1.8**2));
    g.enemies=[];updateEndless(g);
    assert.equal(g.endless.rage,2);
    assert.ok(g.enemies[0].damage > old.damage && g.enemies[0].skillDamage > old.skillDamage);
    assert.equal(g.endless.startedAt,900);
});
