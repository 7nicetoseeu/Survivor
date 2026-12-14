import { field, area, shardVolley } from './powers.js';
/**
 * @module weapons
 * @description Single `Weapon` class that consumes a definition from
 * `data.js` and dispatches to the appropriate `_fire*` strategy each tick.
 * Level scaling formulas:
 *   damage   = base * (1 + (lvl-1) * 0.2) * player.damageMult * critMult
 *   cooldown = base * 0.92^(lvl-1) * player.cooldownMult
 *   range    = base * (1 + (lvl-1) * 0.1) * player.areaMult
 * At `lvl === def.evolveLevel` (5) the weapon enters its shape-changing
 * evolution — see `isEvolved()` and per-type handling below.
 *
 * Dependencies: `./entities.js` (Mine, OrbitShard, Projectile).
 *
 * Exports:
 *   - class Weapon
 */

import { Mine, OrbitShard, Projectile } from './entities.js';
import { WHIP_DURATION } from './combat-art.js';

export class Weapon {
    constructor(def) {
        this.def = def;
        this.id = def.id;
        this.name = def.name;
        this.icon = def.icon;
        this.level = 1;
        this.cooldown = 0;
        this.swing = null; // unevolved whip, in world coordinates
        this._shards = null; // orbit-only
    }

    levelUp() {
        this.level++;
    }

    isEvolved() {
        return !!this.def.evolveLevel && this.level >= this.def.evolveLevel;
    }

    update(dt, player, game) {
        // Orbit weapon ticks every frame (maintains shards), but re-fires on cooldown
        // to refresh damage state. Everything else fires on its cooldown.
        if (this.def.type === 'orbit') {
            this._ensureShards(player);
            for (const s of this._shards) s.update(dt, player, game);
            if(this.mutation===2 && (this.cooldown-=dt)<=0){this.cooldown=1.4;shardVolley(game,player,this);}

            return;
        }
        if (this.swing) {
            this.swing.age += dt;
            if (this.swing.age >= WHIP_DURATION) this.swing = null;
        }
        this.cooldown -= dt;
        if (this.cooldown <= 0) {
            this.fire(player, game);
            this.cooldown = this.getCooldown(player);
        }
    }

    getDamage(player) {
        let base = this.def.baseDamage * (1 + (this.level - 1) * 0.2) * player.getDamageMult() * (player.blessing==='focus'?1.7:1);
        // iter-14 evolution micro-tweak: a per-weapon evolved damage scalar.
        if (this.isEvolved() && this.def.evolveDamageMult) {
            base *= this.def.evolveDamageMult;
        }
        return base;
    }

    _rollCrit(player, game, baseDamage, x, y, color) {
        // iter-14: evolved weapons may add a flat crit-chance bonus on top
        // of the player's passive-derived crit chance. Stacks additively
        // because the player's crit chance is already a sum of LUCK stacks.
        let chance = player.getCritChance();
        if (this.isEvolved() && this.def.evolveBonusCrit) {
            chance += this.def.evolveBonusCrit;
        }
        if (chance > 0 && Math.random() < chance) {
            const critMult = player.getCritMult ? player.getCritMult() : 2;
            const dmg = baseDamage * critMult;
            if(this.id==='lightning'&&this.mutation===2){field(game,{x,y:y+20},94,dmg,'#ffd882',0.25);game.effects.attacks.emit('bolt',{x,y:y-140},{x:0,y:160},0.24);}
            game.createFloatingText(Math.round(dmg), x, y, '#ffee44', { crit: true });
            return dmg;
        }
        game.createFloatingText(Math.round(baseDamage), x, y, color);
        return baseDamage;
    }

    getCooldown(player) {
        let cd = this.def.baseCooldown * Math.pow(0.92, this.level - 1) * player.getCooldownMult();
        // iter-14: evolution can shave additional cooldown (Twin Arc).
        if (this.isEvolved() && this.def.evolveCooldownMult) {
            cd *= this.def.evolveCooldownMult;
        }
        return cd;
    }

    getRange(player) {
        return (this.id==='garlic'&&this.isEvolved()?1.35:1)*this.def.baseRange * (1 + (this.level - 1) * 0.1) * player.getAreaMult();
    }

    getOrbitShardCount(player) {
        // Each 2 weapon levels adds a shard; evolved doubles and mirrors.
        let n = this.def.projectileCount + Math.floor((this.level - 1) / 2);
        if (this.isEvolved()) n = n * 2;
        // Extra shard for every 2 cooldown passives (just a fun passive synergy).
        const extra = Math.floor((player.passives?.cooldown?.count || 0) / 2);
        return Math.min(12, n + extra) + (this.mutation===0?4:0);
    }

    _ensureShards(player) {
        const count = this.getOrbitShardCount(player);
        const radius = this.getRange(player);
        const dmg = this.getDamage(player);
        if (!this._shards || this._shards.length !== count) {
            this._shards = [];
            for (let i = 0; i < count; i++) {
                this._shards.push(new OrbitShard(this, i, count, radius, dmg));
            }
        } else {
            // Update params in place.
            for (const s of this._shards) {
                s.radius = radius;
                s.damage = dmg;
                s.total = count;
            }
        }
    }

    renderExtras(ctx, reduced) {
        if (this.def.type === 'orbit' && this._shards) {
            for (const s of this._shards) s.render(ctx, reduced);
        }
    }

    fire(player, game) {
        switch (this.def.type) {
            case 'melee':
                if(this.mutation===2)game.effects.schedule(0.24,()=>this._fireMelee(player,game));
                return this._fireMelee(player, game);
            case 'projectile':
                return this._fireProjectile(player, game);
            case 'instant':
                return this._fireInstant(player, game);
            case 'aura':
                return this._fireAura(player, game);
            case 'mine':
                return this._fireMine(player, game);
            case 'nova':
                return this._fireNova(player, game);
            case 'drain':
                return this._fireDrain(player, game);
        }
    }

    _fireMelee(player, game) {
        const range = this.getRange(player);
        const baseDmg = this.getDamage(player);
        const hit = new Set();
        const evolved = this.isEvolved();
        // iter-16 perf: query the spatial hash for the bounding-box of the
        // sweep instead of walking every enemy. With 200 enemies on screen
        // the linear scan was ~200 hypot calls per fire — the hash trims it
        // to whatever lives in the overlapping cells (typically <30 in a
        // forest spawn cluster).
        const candidates = game?.spatial
            ? game.spatial.queryRect(player.x, player.y, Math.max(range, 40))
            : game.enemies;
        for (const enemy of candidates) {
            const dx = enemy.x - player.x;
            const dy = enemy.y - player.y;
            if (evolved) {
                // Full circular sweep
                if (Math.hypot(dx, dy) > range) continue;
            } else {
                if (Math.abs(dx) > range) continue;
                if (Math.abs(dy) > 40) continue;
            }
            if (hit.has(enemy)) continue;
            if(enemy.hp<=0)continue;
            hit.add(enemy);
            const rawDmg = this._rollCrit(player, game, baseDmg, enemy.x, enemy.y - 20, '#ffaa00');
            const dmg = player.applyDamageBonuses ? player.applyDamageBonuses(enemy, rawDmg) : rawDmg;
            enemy.takeDamage(dmg, game);
            if(this.mutation===1 && enemy.hp<=0)player.heal(2,game);
            if(this.mutation===0){
                let prev=enemy;
                const seen=new Set([enemy]);
                for(let i=0;i<3;i++){
                    const q=game.enemies.find(b=>b.hp>0&&!seen.has(b)&&Math.hypot(b.x-prev.x,b.y-prev.y)<180);
                    if(!q)break;
                    q.takeDamage(dmg*0.7, game);game.effects.attacks.emit('bolt',prev,{x:q.x-prev.x,y:q.y-prev.y},0.23);seen.add(q);prev=q;
                }
            }
        }
        if (evolved) {
            game.effects?.attacks?.emit('sweep', player, range, 0.31);
            for (const e of hit) game.effects?.hit?.(e.x, e.y, '255,149,164');
        } else {
            // Snapshot contact points before enemies move or are removed on death.
            this.swing = {
                x: player.x, y: player.y, range, age: 0,
                hits: Array.from(hit, (enemy) => ({ x: enemy.x - player.x, y: enemy.y - player.y }))
            };
        }
        game.audio.shoot();
    }

    _fireProjectile(player, game) {
        let count = this.def.projectileCount + Math.floor((this.level - 1) / 2);
        if (this.isEvolved() && this.id === 'knife') count = Math.max(count, 5);
        if (this.isEvolved() && this.id === 'magic_wand') count += 2;
        if (this.isEvolved() && this.id === 'axe') count = Math.max(count, 2);
        if (this.isEvolved() && this.id === 'boomerang') count = Math.max(count, 2);
        if (this.isEvolved() && this.id === 'retro_blaster') count = Math.max(count, 3);
        if(this.mutation===0 && ['magic_wand','retro_blaster'].includes(this.id))count+=3;
        const spreadDeg = count > 1 ? (this.isEvolved() ? 24 : 14) : 0;
        const target = game.spatial.findNearestEnemy(player.x, player.y, this.getRange(player));
        if (!target) return;
        const base = Math.atan2(target.y - player.y, target.x - player.x);
        for (let i = 0; i < count; i++) {
            const offset = ((i - (count - 1) / 2) * spreadDeg * Math.PI) / 180;
            game.projectiles.push(
                new Projectile(
                    player.x,
                    player.y,
                    base + offset,
                    this.def,
                    this.getDamage(player),
                    this.level,
                    player
                )
            );
            const shot=game.projectiles.at(-1);
            shot.mutation=this.mutation;
            if(this.id==='axe'&&this.mutation===1){shot.boomerang=true;shot.arc=false;}
            if(this.id==='axe'&&this.mutation===2){shot.size*=2.5;shot.damage*=2;}
            if(this.id==='boomerang'&&this.mutation===0){shot.speed*=1.8;shot.vx*=1.8;shot.vy*=1.8;}
            if(this.id==='retro_blaster'&&this.mutation===1){
                for(let j=1;j<=4;j++)game.effects.schedule(j*0.065,()=>game.projectiles.push(new Projectile(player.x,player.y,base+offset,this.def,this.getDamage(player),this.level,player)));
            }
        }
        game.audio.shoot();
    }

    _fireInstant(player, game) {
        const range = this.getRange(player);
        const baseDmg = this.getDamage(player);
        // iter-16 perf: spatial probe + materialise into an array (we still
        // need indexed access for the random-pick loop and the chain hops).
        const candIter = game?.spatial
            ? game.spatial.queryRect(player.x, player.y, range)
            : game.enemies;
        const targets = [];
        for (const e of candIter) {
            if (Math.hypot(e.x - player.x, e.y - player.y) < range) targets.push(e);
        }
        if (!targets.length) return;
        const evolved = this.isEvolved();
        const strikes = evolved ? Math.min(3, targets.length) : 1;
        const picked = new Set();
        for (let i = 0; i < strikes; i++) {
            let target = null;
            while (picked.size < targets.length) {
                const cand = targets[Math.floor(Math.random() * targets.length)];
                if (!picked.has(cand)) {
                    target = cand;
                    picked.add(cand);
                    break;
                }
            }
            if (!target) break;
            const rawDmg = this._rollCrit(player, game, baseDmg, target.x, target.y - 20, '#ffff66');
            const dmg = player.applyDamageBonuses ? player.applyDamageBonuses(target, rawDmg) : rawDmg;
            target.takeDamage(dmg, game);
            if(this.mutation===1)field(game,target,110,dmg*0.45,'#ffdf64',2.4);
            game.effects?.attacks?.emit('bolt', { x: target.x, y: target.y - 160 }, { x: 0, y: 160 }, 0.23);

            if (this.def.chain && this.level >= 3) {
                let current = target;
                const chained = new Set([current]);
                const chainCount = this.def.chainCount + (evolved?2:0) + (this.mutation===0?4:0);
                for (let c = 0; c < chainCount; c++) {
                    let nearest = null,
                        minD = Infinity;
                    // iter-16 perf: Lightning chain hops within 180 px, so
                    // a per-hop spatial probe of the same radius is the
                    // exact set we want. Drops chain cost from O(C × N) to
                    // O(C × cells_in_180px) which is small-constant on
                    // even the densest waves.
                    const hopCands = game?.spatial
                        ? game.spatial.queryRect(current.x, current.y, 180)
                        : game.enemies;
                    for (const e of hopCands) {
                        if (chained.has(e)) continue;
                        const d = Math.hypot(e.x - current.x, e.y - current.y);
                        if (d < 180 && d < minD) {
                            minD = d;
                            nearest = e;
                        }
                    }
                    if (!nearest) break;
                    nearest.takeDamage(dmg * 0.7, game);
                    game.effects?.attacks?.emit('bolt', current, {
                        x: nearest.x - current.x,
                        y: nearest.y - current.y
                    }, 0.23);
                    chained.add(nearest);
                    current = nearest;
                }
            }
        }
        game.audio.shoot();
    }

    _fireAura(player, game) {
        if(this.mutation===2 && game.gameTime>=(this.pushAt||0)){
            this.pushAt=game.gameTime+1.2;area(game,player,this.getRange(player),0,-45);field(game,player,this.getRange(player),0,'#8bffc5');
        }
        const range = this.getRange(player);
        const dmg = this.getDamage(player);
        // iter-16 perf: cells overlapping the aura radius only. Aura is
        // called every cooldown tick (~1s default) so the savings stack up.
        const candidates = game?.spatial
            ? game.spatial.queryRect(player.x, player.y, range)
            : game.enemies;
        for (const enemy of candidates) {
            const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
            if (d < range) enemy.takeDamage(dmg, game);
                if(this.mutation===0){enemy.poison=Math.min(12,(enemy.poison||0)+1);enemy.takeDamage(dmg*enemy.poison*0.2, game);}
                if(this.mutation===1)player.heal(dmg*0.03,game);
        }
        if (Math.random() < 0.4) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * range;
            game.createParticles(
                player.x + Math.cos(a) * r,
                player.y + Math.sin(a) * r,
                '#88ff88',
                1
            );
        }
    }

    _fireMine(player, game) {
        const radius = this.getRange(player);
        const dmg = this.getDamage(player);
        const first = game.mines?.length || 0;
        const fuse = this.def.fuse || 1.2;
        game.mines = game.mines || [];
        game.mines.push(new Mine(player.x, player.y, radius, dmg, fuse));
        if (this.isEvolved()) {
            // Cluster: second mine offset slightly
            const a = Math.random() * Math.PI * 2;
            game.mines.push(
                new Mine(
                    player.x + Math.cos(a) * 60,
                    player.y + Math.sin(a) * 60,
                    radius * 0.8,
                    dmg,
                    fuse
                )
            );
        }
        for(const mine of game.mines.slice(first))mine.mutation=this.mutation;
        game.audio?.shoot?.();
    }

    /**
     * Frost Nova: radial burst centred on the hero that damages every foe
     * within `range` and applies a timed slow. Evolved variant fires a
     * second delayed ring at 60% strength for a staggered AOE.
     */
    _fireNova(player, game) {
        const range = this.getRange(player);
        const baseDmg = this.getDamage(player);
        const slowPct = this.def.slowPct ?? 0.5;
        const slowDur = this.def.slowDuration ?? 1.2;
        // iter-16 perf: spatial probe instead of a full enemy walk. Nova has
        // a fairly wide range (~range+nova default), so several cells are
        // visited each fire — but in dense waves this still shaves >70%
        // of the per-enemy hypot() calls.
        const candidates = game?.spatial
            ? game.spatial.queryRect(player.x, player.y, range)
            : game.enemies;
        for (const enemy of candidates) {
            const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
            if (d < range) {
                const rawDmg = this._rollCrit(player, game, baseDmg, enemy.x, enemy.y - 20, '#88ddff');
                const dmg = player.applyDamageBonuses ? player.applyDamageBonuses(enemy, rawDmg) : rawDmg;
                enemy.takeDamage(dmg, game);
                // Slow is cooperative: entities.js reads `slowTimer` / `slowPct`.
                if (!enemy.slowTimer || enemy.slowTimer < slowDur) {
                    enemy.slowTimer = slowDur;
                    enemy.slowPct = slowPct;
                }
            }
        }
        if(this.mutation===0)area(game,player,range,0,0,2.4);
        if(this.mutation===1)shardVolley(game,player,this,12);
        if(this.mutation===2)for(const delay of [0.22,0.65]) game.effects.schedule(delay,()=>{area(game,player,range,baseDmg);game.effects.attacks.emit('frost',player,range,0.36);});
        game.effects?.attacks?.emit('frost', player, range, 0.36);
        if (this.isEvolved()) {
            // Queue a follow-up pulse ~0.4s later, at 60% damage. Goes through
            // the effects layer so it pauses with the game / tab visibility,
            // unlike a wall-clock setTimeout. Captures `range`/`baseDmg` at
            // fire-time so a stat change between pulses doesn't retro-buff.
            const r = range;
            const d2 = baseDmg * 0.6;
            game.effects?.schedule?.(0.4, () => {
                if (!game.player || game.player.dead) return;
                // iter-16 perf: spatial probe for the delayed pulse too —
                // by the time it fires the enemy roster may have grown,
                // and the linear scan was the dominant cost on tundra
                // when the player held an evolved nova during a heavy wave.
                const cands = game?.spatial
                    ? game.spatial.queryRect(player.x, player.y, r)
                    : game.enemies;
                for (const e of cands) {
                    const d = Math.hypot(e.x - player.x, e.y - player.y);
                    if (d < r) e.takeDamage(d2, game);
                }
                game.effects?.attacks?.emit('frost', player, r, 0.36);
            });
        }
        game.audio?.shoot?.();
    }

    /**
     * Soul Drain: short-range tether to the nearest foe. Ticks damage each
     * fire, and heals the hero for `lifestealPct × damageDealt`. Evolved
     * variant drains two foes simultaneously.
     */
    _fireDrain(player, game) {
        const range = this.getRange(player);
        const baseDmg = this.getDamage(player);
        const steal = this.def.lifestealPct ?? 0.25;
        const targetCount = (this.isEvolved()?2:1)+(this.mutation===0?3:0);
        const targets = [];
        // Pick nearest N enemies within range.
        const nearby = game.enemies
            .filter((e) => Math.hypot(e.x - player.x, e.y - player.y) < range)
            .sort(
                (a, b) =>
                    Math.hypot(a.x - player.x, a.y - player.y) -
                    Math.hypot(b.x - player.x, b.y - player.y)
            );
        for (let i = 0; i < targetCount && i < nearby.length; i++) targets.push(nearby[i]);
        if (!targets.length) return;
        let totalDmg = 0;
        for (const e of targets) {
            const rawDmg = this._rollCrit(player, game, baseDmg, e.x, e.y - 16, '#ff66aa');
            const dmg = player.applyDamageBonuses ? player.applyDamageBonuses(e, rawDmg) : rawDmg;
            e.takeDamage(dmg, game);
            totalDmg += dmg;
            if(this.mutation===2){area(game,e,85,dmg);field(game,e,85,0,'#fc63aa');}
            game.effects?.attacks?.emit('drain', player, e, Math.min(0.24, this.getCooldown(player)));
        }
        if(this.mutation===1)player.barrier=Math.min(player.maxHp,player.barrier+totalDmg*0.15);
        if (player.heal) player.heal(totalDmg * steal, game);
    }
}
