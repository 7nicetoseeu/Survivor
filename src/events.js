import { CONFIG } from './config.js';
import { ENEMIES, BOSSES, PASSIVES } from './data.js';
import { Enemy } from './entities.js';
import { sample, pick, text } from './run-rules.js';
import { t } from './i18n.js';

const {ARENA_WIDTH:W, ARENA_HEIGHT:H} = CONFIG;
const tau = Math.PI*2;
const clamp = (v,l,h) => Math.max(l,Math.min(h,v));
export const EVENTS = {
    siege:[30,'四面楚歌','Surrounded','三波包围逐波增强，击穿防线','Break through three increasingly strong rings'],
    march:[30,'死亡行军','Death march','整排行军，集中火力突围','Break through the unbroken ranks'],
    night:[45,'黑暗降临','Nightfall','视野缩小，留意弹丸','Watch for incoming shots'],
    zone:[60,'生存禁区','Safe zone','圈外减速 90%，最后 10 秒跟随移动','90% slower outside. Follow the ring in the last 10s'],
    chest:[60,'混沌宝箱','Chaos chest','靠近开启，可能释放首领','Approach to open. Beware of bosses'],
    maze:[60,'围城模式','Labyrinth','外墙封闭，敌人和弹丸可穿墙','Sealed exits. Foes and shots pass through walls'],
    warp:[60,'空间位移','Displacement','每 10 秒传送，提前 2 秒显示落点','Teleport every 10s with 2s warning']
};
const label = id => text(...EVENTS[id].slice(1,3));
const hint = id => text(...EVENTS[id].slice(3));
const MAZE_BUILD_TIME = 0.28;
const ORBIT_RADIUS = 150;
const MIN_RADIUS = 140;
const ZONE_RADII = [650, 550, 450, 350, 230, MIN_RADIUS];
const RINGS = [
    { count: 54, hp: 1, speed: 1 },
    { count: 66, hp: 1.25, speed: 1.15 },
    { count: 78, hp: 1.5, speed: 1.3 }
];

export function safeZone(origin, age) {
    const elapsed = clamp(age, 0, 60);
    if (elapsed < 50) {
        const i = Math.floor(elapsed / 10);
        const r = ZONE_RADII[i] + (ZONE_RADII[i+1] - ZONE_RADII[i]) * (elapsed / 10 - i);
        return { x: origin.x, y: origin.y, r };
    }
    // Arc length = speed × elapsed time. The circle starts exactly at the end of the shrink.
    const speed = (origin.openingSpeed ?? CONFIG.PLAYER_SPEED) * CONFIG.ZONE_SPEED_RATIO;
    const angle = (elapsed - 50) * speed / ORBIT_RADIUS;
    return {
        x: origin.x + (origin.direction ?? 1) * ORBIT_RADIUS * (1 - Math.cos(angle)),
        y: origin.y + ORBIT_RADIUS * Math.sin(angle),
        r: MIN_RADIUS
    };
}
// Five 60 px passages separated by 12 px masonry and a continuous 16 px perimeter.
const HALF = 190, EDGE = 16, PITCH = 72;
const inside = HALF - EDGE;
const partitions = [
    [-114, -174, 12, 144], [-114, -42, 84, 12],
    [-42, -114, 156, 12], [102, -114, 12, 84],
    [-174, 30, 84, 12], [-42, 30, 12, 84], [-42, 102, 84, 12],
    [30, -42, 12, 84], [30, 30, 84, 12], [102, 102, 12, 72]
];
function mazeCenter(p) {
    return {x: clamp(p.x, HALF, W-HALF), y: clamp(p.y, HALF, H-HALF)};
}
export function labyrinth(p, rot) {
    const center = mazeCenter(p);
    const wall = (x, y, w, h, outer = false) => ({x: center.x + x, y: center.y + y, w, h, outer});
    const walls = [
        wall(-HALF, -HALF, HALF*2, EDGE, true), wall(-HALF, inside, HALF*2, EDGE, true),
        wall(-HALF, -inside, EDGE, inside*2, true), wall(inside, -inside, EDGE, inside*2, true)
    ];
    for (let [x,y,w,h] of partitions) {
        for (let i = 0; i < rot; i++) [x,y,w,h] = [-y-h,x,h,w];
        walls.push(wall(x,y,w,h));
    }
    return walls;
}
function cellOf(p, center) {
    const col = Math.round((p.x - center.x) / PITCH) + 2;
    const row = Math.round((p.y - center.y) / PITCH) + 2;
    return col < 0 || row < 0 || col > 4 || row > 4 ? -1 : row * 5 + col;
}
function cellCenter(i, center) {
    return {x: center.x + (i % 5 - 2) * PITCH, y: center.y + (Math.floor(i / 5) - 2) * PITCH};
}
function drawMaze(c, center, walls, progress) {
    const x = center.x - HALF, y = center.y - HALF, span = 2*HALF;
    c.save();
    c.fillStyle = '#0a1021dc'; c.fillRect(x,y,span,span);
    // Ground inlays make the open floor legible under projectiles and floating text.
    for (let i = 0; i < 25; i++) {
        const pos = cellCenter(i, center);
        c.strokeStyle = '#63578050'; c.lineWidth = 1;
        c.strokeRect(pos.x-27, pos.y-27, 54, 54);
        c.fillStyle = '#aa97bd50'; c.fillRect(pos.x-1.5,pos.y-1.5,3,3);
    }
    c.globalAlpha = 0.5 + 0.5*progress;
    c.translate(0, -18*(1-progress));
    c.shadowColor = '#ff9b37'; c.shadowBlur = 10;
    c.strokeStyle = '#ffca69'; c.lineWidth = 3; c.strokeRect(x+1.5,y+1.5,span-3,span-3);
    c.shadowBlur = 0;
    for (const w of walls) {
        const vertical = w.h > w.w;
        const tint = w.outer ? '#ffdd8b' : '#bcdaff';
        c.fillStyle = w.outer ? '#714120' : '#3d5589';
        c.fillRect(w.x,w.y,w.w,w.h);
        c.fillStyle = w.outer ? '#c87e30' : '#7194c2';
        c.fillRect(w.x+2,w.y+2,w.w-4,w.h-5);
        c.strokeStyle=tint; c.lineWidth=1.6;
        c.strokeRect(w.x+0.8,w.y+0.8,w.w-1.6,w.h-1.6);
        c.fillStyle = '#15152e99';
        for(let j=24; j<(vertical?w.h:w.w)-4; j+=24){
            if(vertical)c.fillRect(w.x+2,w.y+j,w.w-4,2);
            else c.fillRect(w.x+j,w.y+2,2,w.h-4);
        }
    }
    for(const dx of [-1,1])for(const dy of [-1,1]){
        c.save(); c.translate(center.x+dx*(HALF-8),center.y+dy*(HALF-8)); c.rotate(Math.PI/4);
        c.fillStyle='#492643';c.fillRect(-10,-10,20,20);
        c.strokeStyle='#ffe59b';c.strokeRect(-10,-10,20,20);
        c.fillStyle='#ffbd49';c.fillRect(-5,-5,10,10);c.restore();
    }
    c.restore();
}
function overlap(e,w) {
    const x = e.x-clamp(e.x,w.x,w.x+w.w), y=e.y-clamp(e.y,w.y,w.y+w.h);
    return x*x+y*y < e.size*e.size;
}
export class EventDirector {
    constructor() {
        this.nextAt=60; this.deck=[]; this.walls=[]; this.flash=0; this.build=0;
    }
    outsideZone(p, now) {
        const a = this.current;
        if (a?.id !== 'zone' || now >= a.at + EVENTS.zone[0]) return false;
        const z = safeZone(a, now - a.at);
        return Math.hypot(p.x - z.x, p.y - z.y) > z.r;
    }
    blocked(e) {return this.walls.some(w=>overlap(e,w));}
    resolve(e) {
        for(const w of this.walls) {
            if(!overlap(e,w)) continue;
            const r=e.size;
            const options=[w.x-r-e.x,w.x+w.w+r-e.x,w.y-r-e.y,w.y+w.h+r-e.y];
            const i=options.map(Math.abs).indexOf(Math.min(...options.map(Math.abs)));
            if(i<2) e.x+=options[i]; else e.y+=options[i];
        }
    }
    move(e,g,dt) {
        // Only the player collides with the labyrinth. Keep each enemy's original AI.
        if (e.march) {
            e.x += dt * e.march.x;
            e.y += dt * e.march.y;
            return;
        }
        e.update(dt,g);
    }
    start(g,id,at=g.gameTime) {
        const p=g.player;
        this.last=id;
        this.current={id,at,age:0,pulse:0,x:p.x,y:p.y};
        const a=this.current;
        if(id==='maze') {
            this.center = mazeCenter(p);
            this.walls = labyrinth(p,Math.floor(Math.random()*4));
            // Move the player only if a wall would materialize on them near a map edge.
            if (this.blocked(p)) Object.assign(p, cellCenter(cellOf(p,this.center),this.center));
            this.build = g._reducedMotion() ? 0 : MAZE_BUILD_TIME;
        }
        if (id === 'zone') {
            a.openingSpeed = p.openingSpeed ?? CONFIG.PLAYER_SPEED;
            a.direction = p.x < W / 2 ? 1 : -1;
            a.x = clamp(p.x, MIN_RADIUS, W - MIN_RADIUS);
            const margin = MIN_RADIUS + ORBIT_RADIUS;
            a.y = clamp(p.y, margin, H - margin);
        }
        if(id==='chest') {a.x+=p.x>W/2?-135:135;a.y+=p.y>H/2?-70:70;}
    }
    wave(g, a) {
        const ring = a.id === 'siege';
        const tier = RINGS[a.pulse];
        const {hpMult, dmgMult} = g._computeDifficultyMults();
        const room = CONFIG.MAX_ENEMIES - g.enemies.length;
        const count = Math.min(room, ring ? tier.count : 32);
        const dir = Math.floor(Math.random() * 4) * Math.PI / 2;
        const columns = Math.ceil(count / 2);
        for (let i = 0; i < count; i++) {
            const angle = ring ? dir + tau * i / count : dir;
            const offset = ring ? 0 : (i % columns - (columns - 1) / 2) * 56;
            const dist = ring ? 550 : 550 + 80 * Math.floor(i / columns);
            const c = Math.cos(angle), s = Math.sin(angle);
            const e = new Enemy(g.player.x + c*dist - s*offset, g.player.y + s*dist + c*offset,
                ring ? ENEMIES.SKELETON : ENEMIES.GOLEM, hpMult * (ring ? tier.hp : 1), dmgMult);
            if (ring) e.speed *= tier.speed;
            else e.march = {x: -c*125, y: -s*125};
            g.enemies.push(e);
        }
        a.pulse++;
    }
    chest(g,a,roll=Math.random()) {
        const p=g.player;
        if(roll<0.6) {
            const d=pick(Object.values(PASSIVES).filter(item=>!item.riskReward));
            p.bonus[d.id]??={def:d,count:0};p.bonus[d.id].count++;p.recalculateStats();
            return `${t(`passive_${d.id}_name`)} · ${t(`passive_${d.id}_desc`)}`;
        }
        if(roll<0.85) {
            p.level++;p.expToNext=Math.floor(p.expToNext*1.2);p.heal(20,g);g._pendingLevelUps++;
            return text('等级 +1','Level +1');
        }
        const def=pick(Object.values(BOSSES)), {hpMult,dmgMult}=g._computeDifficultyMults();
        const e=new Enemy(p.x+(p.x>W/2?-400:400),p.y,def,hpMult,dmgMult);
        e.chestBoss=true; e.damage=Math.min(e.damage,12+g.gameTime/35);
        g.enemies.push(e);
        return text('释放了','Released ')+t(`boss_${def.id}_name`);
    }
    finish(g,message='') {
        const vw = g.canvas?.width ?? CONFIG.CANVAS_WIDTH;
        const vh = g.canvas?.height ?? CONFIG.CANVAS_HEIGHT;
        if(this.current.id!=='warp')g._updateCamera?.();
        const {worldX:x,worldY:y}=g.camera;
        const a=this.current;
        this.walls=[];this.center=null;this.build=0;this.current=null;
        if(a.id==='chest'&&!message)return;
        this.flash=0.75; this.summary=message||label(a.id)+text(' · 突破成功',' · Cleared');
        for(const e of g.enemies) {
            if(e.march) delete e.march;
            if(e.boss||e.elite||e.hp<=0||e.x<x-e.size||e.x>x+vw+e.size||e.y<y-e.size||e.y>y+vh+e.size)continue;
            e.cleared=true;e.hp=0;
        }
        g.audio?.levelUp?.();g.createParticles(g.player.x,g.player.y,'#fff5bc',32);
    }
    tick(g,dt) {
        this.flash=Math.max(0,this.flash-dt);
        const now=g.gameTime,p=g.player;
        if(now>=this.nextAt-5&&!this.next) {
            // From the checkpoint onward, reserve every boss slot for the active wave.
            const noChest = g.endless || this.nextAt >= CONFIG.SURVIVAL_LIMIT;
            if (noChest) this.deck = this.deck.filter(id => id !== 'chest');
            if(!this.deck.length){
                const pool = Object.keys(EVENTS).filter(id => !noChest || id !== 'chest');
                this.deck=sample(pool,pool.length);
                if(this.deck.at(-1)===this.last)this.deck.unshift(this.deck.pop());
            }
            this.next=this.deck.pop();g.audio?.tone?.({freq:555,dur:0.12,volume:0.12,type:'sine'});
        }
        const a=this.current;
        if(a) {
            a.age=Math.min(60,now-a.at);
            if(['siege','march'].includes(a.id)&&a.age>=a.pulse*10&&a.pulse<3) this.wave(g,a);
            if(a.id==='warp') {
                const left=10*(a.pulse+1)-a.age;
                if(left<=2&&!a.target) {
                    for(let i=0;i<30;i++) {
                        const spot={x:80+Math.random()*(W-160),y:80+Math.random()*(H-160)};
                        if(!g.enemies.some(e=>(e.boss||e.elite)&&Math.hypot(e.x-spot.x,e.y-spot.y)<e.size+65)){a.target=spot;break;}
                    }
                }
                if(left<=0 && a.target) {
                    Object.assign(p,a.target);a.pulse++;a.target=null;
                    p.invincible=true;p.invincibleTimer=Math.max(p.invincibleTimer,1);g._updateCamera();
                    g.createParticles(p.x,p.y,'#cd9eff',24);
                }
            }
            if(a.id==='chest'&&Math.hypot(p.x-a.x,p.y-a.y)<46) this.finish(g,this.chest(g,a));
            else if(a.age>=EVENTS[a.id][0]&&!p.dead)this.finish(g);
        }
        if(now>=this.nextAt && !p.dead) {
            this.nextAt = Math.floor(now/60)*60;
            this.start(g,this.next,this.nextAt);this.next=null;this.nextAt+=60;
        }
    }
    world(c,g) {
        const a=this.current;if(!a)return;
        c.save();
        if (a.id === 'maze') drawMaze(c, this.center, this.walls, 1 - this.build / MAZE_BUILD_TIME);
        if(a.id==='zone') {
            const z=safeZone(a,a.age);
            c.fillStyle='#adce382b';c.beginPath();c.rect(-100,-100,W+200,H+200);c.moveTo(z.x+z.r,z.y);c.arc(z.x,z.y,z.r,0,tau);c.fill('evenodd');
            c.strokeStyle='#d8ff79';c.lineWidth=3;c.beginPath();c.arc(z.x,z.y,z.r,0,tau);c.stroke();
            if (a.age >= 48) {
                const start = Math.max(50, a.age);
                const end = Math.min(start + 2, 60);
                c.strokeStyle = '#edffab'; c.setLineDash([7, 6]); c.beginPath();
                for (let i = 0; i <= 24; i++) {
                    const q = safeZone(a, start + (end - start) * i / 24);
                    c.lineTo(q.x, q.y);
                }
                c.stroke();
                const tip = safeZone(a, end), prev = safeZone(a, end - 0.05);
                c.translate(tip.x, tip.y); c.rotate(Math.atan2(tip.y-prev.y, tip.x-prev.x));
                c.fillStyle = '#f4ffc7'; c.beginPath(); c.moveTo(7,0);
                c.lineTo(-9,-7); c.lineTo(-6,0); c.lineTo(-9,7); c.fill();
            }
        }
        if(a.id==='chest'||a.target) {
            const q=a.target||a;c.translate(q.x,q.y);c.strokeStyle=a.target?'#d39aff':'#ffdc8d';c.lineWidth=3;
            c.beginPath();c.arc(0,0,37+3*Math.sin(a.age*5),0,tau);c.stroke();
            if(!a.target){c.fillStyle='#63324a';c.fillRect(-22,-16,44,32);c.strokeRect(-22,-16,44,32);c.fillStyle='#ffda80';c.fillRect(-22,-3,44,4);c.fillRect(-5,-6,10,13);}
        }
        c.restore();
    }
    outline(c) {
        if (this.build > 0) return;
        c.save();
        for (const wall of this.walls) {
            const {x,y,w,h,outer} = wall;
            c.strokeStyle = '#090d1cce';
            c.lineWidth = 4;
            c.strokeRect(x+2,y+2,w-4,h-4);
            c.strokeStyle = outer ? '#ffcf71' : '#c1e0ff';
            c.lineWidth = 1.6;
            c.strokeRect(x+2,y+2,w-4,h-4);
        }
        c.restore();
    }
    screen(c,g) {
        const {width:vw,height:vh} = c.canvas;
        const a=this.current,p=g.player,x=p.x-g.camera.worldX,y=p.y-g.camera.worldY;
        c.save();
        if(a?.id==='night') {
            const fade=clamp(Math.min(a.age,45-a.age)/3,0,1);
            const v=c.createRadialGradient(x,y,95,x,y,152.5);v.addColorStop(0,'#06071b00');v.addColorStop(1,'#030417ed');c.fillStyle=v;c.globalAlpha=fade;c.fillRect(0,0,vw,vh);c.globalAlpha=1;
            c.save();c.translate(-g.camera.worldX,-g.camera.worldY);g._renderTelegraphs(c);
            for(const shot of g.enemyProjectiles) shot.render(c);c.restore();
        }
        if(this.flash>0){
            const k=this.flash/0.75;c.strokeStyle=`rgba(255,231,160,${k})`;c.lineWidth=6+28*k;
            if(!g._reducedMotion()){c.beginPath();c.arc(x,y,(1-k)*1500,0,tau);c.stroke();}
            c.fillStyle=`rgba(255,243,196,${0.23*k})`;c.fillRect(0,0,vw,vh);
            c.fillStyle='#fff0bb';c.font='bold 23px system-ui';c.textAlign='center';c.fillText(this.summary,vw/2,204);
        }
        if(a?.target){
            c.translate(vw-218,125);c.fillStyle='#111226ef';c.fillRect(0,0,196,160);
            c.fillStyle='#eee1ff';c.font='bold 15px system-ui';c.fillText(`${label('warp')} · ${Math.ceil((a.pulse+1)*10-a.age)}s`,12,23);
            c.translate(8,32);c.strokeStyle='#8872ad';c.strokeRect(0,0,180,120);c.scale(180/W,120/H);
            c.setLineDash([60,45]);c.lineWidth=14;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(a.target.x,a.target.y);c.stroke();c.setLineDash([]);
            for(const q of [p,a.target]) {c.fillStyle=q===p?'#89e7ff':'#ffd881';c.beginPath();c.arc(q.x,q.y,68,0,tau);c.fill();}
        }
        c.restore();
        const tag=document.getElementById('eventTag');
        const status = a?.id === 'maze' ? text('敌人和弹丸可穿墙','Foes and shots pass through') :
            this.outsideZone(p,g.gameTime) ? text('圈外 · 移速 −90%','Outside · Speed −90%') :
            a?.id === 'siege' ? text(`第 ${a.pulse || 1}/3 波`, `Wave ${a.pulse || 1}/3`) : '';
        const current = a ? `◇ ${label(a.id)}  ${Math.ceil(EVENTS[a.id][0]-a.age)}s` : '';
        const next = this.next ? `${Math.ceil(this.nextAt-g.gameTime)}s · ${label(this.next)}` : '';
        const msg = [current, this.next ? next : status, !a && this.next ? hint(this.next) : '']
            .filter(Boolean).join('   /   ');
        if(tag&&tag.textContent!==msg){tag.textContent=msg;tag.title=hint(this.next||a?.id||'siege');}
    }
}
