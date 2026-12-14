import test from 'node:test';
import assert from 'node:assert/strict';
import { Player,Enemy,EnemyProjectile } from '../src/entities.js';
import { Weapon } from '../src/weapons.js';
import { WEAPONS, PASSIVES, ENEMIES, BOSSES, BOSS_SKILLS } from '../src/data.js';
import { Game } from '../src/main.js';
import { EventDirector, EVENTS, safeZone, labyrinth } from '../src/events.js';
import { blessings, bless, locked, rewards, mutations, extras } from '../src/run-rules.js';
import { tickFields } from '../src/powers.js';
import { SpatialHash } from '../src/spatial-hash.js';
import { EffectLayer } from '../src/effects.js';

const noop=()=>{};
function arena(){
    const g=Object.create(Game.prototype);
    Object.assign(g,{player:new Player(1200,800),camera:{worldX:600,worldY:400},gameTime:0,enemies:[],fields:[],
        audio:{levelUp:noop,shoot:noop,tone:noop,explosion:noop,hit:noop},createParticles:noop,createFloatingText:noop,
        spatial:new SpatialHash(64),events:new EventDirector(),effects:new EffectLayer(),save:{settings:{reducedMotion:true}},
        projectiles:[],enemyProjectiles:[],mines:[],_pendingLevelUps:0,shake:noop,onPlayerHurt:noop,dropExp:noop,kills:0});
    return g;
}

test('only five blessings, glass recalculates from the complete build, focus keeps locked options',()=>{
    assert.equal(Object.keys(blessings).length,5);
    const p=new Player(0,0);bless(p,'glass');assert.equal(p.maxHp,50);assert.equal(p.getDamageMult(),2);
    p.addPassive(PASSIVES.MAX_HP);p.recalculateStats();assert.equal(p.maxHp,60);
    p.weapons=[WEAPONS.WHIP,WEAPONS.MINE,WEAPONS.AXE].map(d=>new Weapon(d));p.recalculateStats();assert.equal(p.maxHp,72);
    bless(p,'focus');assert.equal(p.weapons[0].getDamage(p),20*p.getDamageMult()*1.7);
    for(const data of [WEAPONS.KNIFE,WEAPONS.GARLIC,WEAPONS.ORBIT])assert.ok(locked(p,{type:'weapon',data}));
    assert.equal(locked(p,{type:'weapon',data:WEAPONS.WHIP}),false);
});
test('last stand precedes revives and captures fatal source',()=>{
    const g=arena(),p=g.player;bless(p,'life');p.takeDamage(150,g,'void_lord:contact');
    assert.deepEqual([p.hp,p.guard,p.invincibleTimer,p.lives],[1,90,2,2]);
    for(let i=1;i>=0;i--){p.invincible=false;p.takeDamage(80,g);assert.equal(p.lives,i);assert.equal(p.hp,50);}
    p.invincible=false;p.takeDamage(65,g,'reaper:shot');assert.ok(p.dead);assert.deepEqual(p.lastHit,{source:'reaper:shot',hp:50,taken:65});
});
test('independent boss contact damage and skill cards, no treasure boss progress',()=>{
    const g=arena(),p=g.player;g.gameTime=600;
    const {dmgMult,hpMult}=g._computeDifficultyMults();const e=new Enemy(0,0,BOSSES.VOID_LORD,hpMult,dmgMult);
    assert.equal(e.damage,28);assert.equal(e.maxHp,24000);
    assert.equal(rewards(p,e.id).length,2);p.chaos=true;const list=rewards(p,e.id);assert.equal(new Set(list).size,3);
    assert.ok(list.some(d=>(d.source||d.id)===e.id));e.chestBoss=true;g._onEnemyKilled(e,4,4);assert.equal(p.bossSkills.length,0);
});
test('events cycle, warnings five seconds early and last warp precedes screen clear',()=>{
    const g=arena(),ev=g.events;g.gameTime=55;ev.tick(g,0.01);assert.ok(ev.next);assert.equal(ev.deck.length,6);
    ev.next='warp';g.gameTime=60;ev.tick(g,0.01);const a=ev.current;let warps=0;
    g._updateCamera=()=>warps++;
    for(let n=1;n<=60;n++){
        g.gameTime=60+n;ev.tick(g,1);
        if(n%10===8||n%10===9)assert.ok(a.target);else assert.ok(!a.target);
    }
    assert.equal(warps,6);assert.equal(a.pulse,6);assert.ok(ev.flash>0);
});
test('event completion clears visible mobs only, includes no splitter children',()=>{
    const g=arena(),ev=g.events;ev.start(g,'night');
    g.enemies=[new Enemy(1100,750,ENEMIES.SLIME,1,1),new Enemy(1250,760,BOSSES.REAPER,1,1),new Enemy(0,0,ENEMIES.BAT,1,1)];
    ev.finish(g);assert.equal(g.enemies[0].hp,0);assert.ok(g.enemies.slice(1).every(e=>e.hp>0));
    g._updateEnemies(.01,1,1);assert.ok(!g.enemies.some(e=>e.id==='slimeling'));
});
test('all maze rotations permit spawn, walls block and release, shrinking circle moves for last ten seconds',()=>{
    const g=arena(),ev=g.events,p=g.player;
    for(let i=0;i<4;i++){ev.walls=labyrinth(p,i);assert.ok(!ev.blocked(p));const w=ev.walls[0],q={x:w.x+3,y:w.y+2,size:20};ev.resolve(q);assert.ok(!ev.blocked(q));}
    ev.start(g,'maze');ev.finish(g);assert.equal(ev.walls.length,0);
    assert.deepEqual([0,10,20,30,40,50,55,60].map(i=>safeZone(p,i).r),[650,550,450,350,230,140,140,140]);
    assert.ok(safeZone(p,60).x>safeZone(p,50).x);
});
test('all seven events run for a minute without leaving geometry or losing timing',()=>{
    for(const id of Object.keys(EVENTS)){
        const g=arena();g.events.nextAt=120;g.events.start(g,id);
        for(let i=1;i<=1200;i++) {g.gameTime=i/20;g.events.tick(g,0.05);}
        assert.equal(g.events.current,null,id);assert.equal(g.events.walls.length,0);
    }
});
test('chest thresholds, passives outside slots and retained XP',()=>{
    const g=arena(),ev=g.events;g.player.exp=13;
    ev.chest(g,{},0.5999);assert.equal(Object.keys(g.player.bonus).length,1);assert.equal(Object.keys(g.player.passives).length,0);
    ev.chest(g,{},0.6);assert.equal(g._pendingLevelUps,1);assert.equal(g.player.level,2);assert.equal(g.player.exp,13);
    ev.chest(g,{},0.85);assert.ok(g.enemies[0].chestBoss);
});
for(const def of Object.values(WEAPONS))test(`${def.id}: three mutations coexist with evolution`,()=>{
    assert.equal(mutations[def.id].length,3);assert.equal(def.evolveLevel,5);
    for(let i=0;i<3;i++){
        const g=arena(),p=g.player,w=new Weapon(def);p.weapons.push(w);w.level=5;w.mutation=i;
        for(let j=0;j<8;j++)g.enemies.push(new Enemy(1220+j*20,800,ENEMIES.BAT,2000,1));
        g.spatial.insertAll(g.enemies);
        for(let k=0;k<60;k++){
            g.gameTime+=0.05;w.update(0.05,p,g);g._updateProjectiles(.05);g._updateMines(.05);tickFields(g,.05);g.effects.update(.05);
        }
        assert.ok(g.enemies.every(e=>Number.isFinite(e.hp)),def.id);
        assert.ok(g.enemies.some(e=>e.hp<e.maxHp),`${def.id} ${i} no damage`);
    }
});
test('all twelve powers activate on the combat clock',()=>{
    const g=arena();g.enemies.push(new Enemy(1250,800,ENEMIES.BAT,2000,1));g.spatial.insertAll(g.enemies);
    for(const d of [...Object.values(BOSS_SKILLS),...Object.values(extras)])g.triggerBossSkill(g.player,d);
    tickFields(g,.05);assert.equal(g.timeStop,3);assert.ok(g.fields.length>=6);
});

test('large homing searches use occupied cells and obey the requested radius',()=>{
    const grid=new SpatialHash(64), a={x:1800,y:140},b={x:2200,y:10};grid.insertAll([a,b]);
    grid.queryRect=()=>{throw Error('large range visited empty cells');};
    assert.equal(grid.findNearestEnemy(0,0,9999),a);
    assert.equal(grid.findNearestEnemy(0,0,1200),null);
});
test('last stand uses a strict 70% threshold and a 90 second cooldown',()=>{
    const g=arena(),p=g.player;g.input={getMoveVector:()=>({x:0,y:0})};
    p.takeDamage(110,g);p.update(89,g);assert.equal(p.guard,1);p.update(1,g);assert.equal(p.guard,0);
    p.hp=70;p.takeDamage(80,g);assert.ok(p.dead);
});

// Desktop event tuning: arena, sealed walls, complete enemy ranks and terrain modifiers.
test('arena spans exactly two viewport widths and heights', async () => {
    const {CONFIG} = await import('../src/config.js');
    assert.equal(CONFIG.ARENA_WIDTH, 2 * CONFIG.CANVAS_WIDTH);
    assert.equal(CONFIG.ARENA_HEIGHT, 2 * CONFIG.CANVAS_HEIGHT);
});

test('death march fills every slot in both rows and siege closes the ring with stronger waves', () => {
    const g = arena(), ev = g.events;
    ev.start(g,'march');
    ev.wave(g,ev.current);
    assert.equal(g.enemies.length,32);
    for (const row of [g.enemies.slice(0,16),g.enemies.slice(16)]) {
        for (let i=1;i<row.length;i++) {
            assert.ok(Math.abs(Math.hypot(row[i].x-row[i-1].x,row[i].y-row[i-1].y)-56)<1e-6);
        }
    }
    ev.start(g,'siege');
    let hp=0,speed=0;
    for (const n of [54,66,78]) {
        g.enemies=[];
        ev.wave(g,ev.current);
        assert.equal(g.enemies.length,n);
        for (let i=0;i<n;i++) {
            const e=g.enemies[i], next=g.enemies[(i+1)%n];
            assert.ok(Math.hypot(e.x-next.x,e.y-next.y) < 2*(g.player.size+e.size));
            assert.ok(e.maxHp>hp && e.speed>speed);
        }
        hp=g.enemies[0].maxHp; speed=g.enemies[0].speed;
    }
});

test('last ten seconds use 60% of opening speed, stay inside the arena and ignore later stat changes', () => {
    for(const [x,y] of [[20,20],[2380,1580],[1200,800]]) {
        for(const speed of [240,240*1.2,240*0.88*0.9]) {
            const g=arena(),p=g.player;
            Object.assign(p,{x,y,openingSpeed:speed});
            g.events.start(g,'zone');
            const a=g.events.current;
            p.openingSpeed*=2;
            let prev=safeZone(a,50);
            for(let step=1;step<=600;step++) {
                const z=safeZone(a,50+step/60);
                assert.equal(z.r,140);
                assert.ok(z.x>=140 && z.x<=2260 && z.y>=140 && z.y<=1460);
                assert.ok(Math.abs(Math.hypot(z.x-prev.x,z.y-prev.y)*60-speed*0.6)<0.01);
                prev=z;
            }
        }
    }
});

test('outside the safe zone only speed is reduced, returning or timing out restores speed', () => {
    const g=arena(),p=g.player;
    g.input={getMoveVector:()=>({x:1,y:0})};
    g.stageMods={playerSpeedMult:0.9};
    g.events.start(g,'zone');
    g.gameTime=47;
    p.x=1620;
    for(let i=0;i<20;i++) {g.gameTime+=0.05;p.update(0.05,g);g.events.tick(g,0.05);}
    assert.ok(Math.abs(p.x-1641.6)<1e-6);
    assert.equal(p.hp,100);
    p.x=1200;p.update(0.05,g);
    assert.ok(Math.abs(p.x-1210.8)<1e-6);
    g.gameTime=60;p.x=1700;p.update(0.05,g);
    assert.ok(Math.abs(p.x-1710.8)<1e-6);
});

test('sealed 380px maze fits all edges, every cell connected, no escape on fast moves', () => {
    for(const x of [20,82,1200,2300,2380])for(const y of [20,126,800,1520,1580]) {
        const g=arena(),p=g.player,ev=g.events;
        Object.assign(p,{x,y});ev.start(g,'maze');
        assert.ok(!ev.blocked(p));
        // Flood passage centers with a player-sized probe to check connectivity.
        const cell = i => ({x:ev.center.x+(i%5-2)*72,y:ev.center.y+(Math.floor(i/5)-2)*72});
        const reachable = new Set([12]);
        for (const i of reachable) for(const j of [i-1,i+1,i-5,i+5]) {
            if(j<0 || j>=25 || reachable.has(j)) continue;
            const a=cell(i), b=cell(j);
            if(Math.abs(a.x-b.x)>72)continue;
            if(!ev.blocked({x:(a.x+b.x)/2,y:(a.y+b.y)/2,size:p.size})) reachable.add(j);
        }
        assert.equal(reachable.size,25);
        const outer=ev.walls.filter(w=>w.outer);
        assert.equal(outer.length,4);
        for(const w of outer)assert.ok(w.x>=0 && w.y>=0 && w.x+w.w<=2400 && w.y+w.h<=1600);
        assert.equal(outer[0].w,380);
        for(const [dx,dy] of [[1,0],[1,1],[0,-1],[-1,-1],[-1,0],[0,1]]) {
            g.input={getMoveVector:()=>({x:dx,y:dy})};
            p.update(1.8,g);
            assert.ok(Math.abs(p.x-ev.center.x)<=154.00001 && Math.abs(p.y-ev.center.y)<=154.00001);
            assert.ok(!ev.blocked(p));
        }
    }
});


test('maze walls neither displace enemies nor stop pursuit or hostile projectiles', () => {
    const g=arena(),ev=g.events,p=g.player;
    const mob=new Enemy(p.x-182,p.y,ENEMIES.SKELETON,1,1);
    g.enemies.push(mob);
    ev.start(g,'maze');
    assert.equal(mob.x,p.x-182);
    assert.ok(ev.blocked(mob));
    mob.x=p.x-230;
    const shot=new EnemyProjectile(mob.x,p.y,0,200,11);
    for(let i=0;i<24;i++) {
        ev.move(mob,g,0.05);
        if(!shot.shouldRemove)shot.update(0.05,g);
    }
    assert.ok(Math.abs(mob.x-(p.x-116))<0.001);
    assert.equal(mob.y,p.y);
    assert.equal(p.hp,89);
    assert.ok(shot.shouldRemove);
    for(let i=0;i<18;i++)ev.move(mob,g,0.05);
    assert.ok(Math.abs(mob.x-p.x)<p.size+mob.size);
});
