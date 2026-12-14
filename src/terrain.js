import { bossColors } from './portraits.js';
import { CONFIG } from './config.js';
const tau=Math.PI*2;
const {CANVAS_WIDTH:w,CANVAS_HEIGHT:h}=CONFIG;
const motifs = {
    forest:['#304c4c','#192f36','M-4 10H4V0H-4Z M0 -39L-17 -12H-11L-22 3H22L11 -12H17Z','M0 -39L-17 -12H-11L-22 3H0Z'],
    crypt:['#4b435b','#292639','M-17 8V2H-13V-18Q0 -38 13 -18V2H17V8Z','M-2 -21H2V-16H8V-12H2V-4H-2V-12H-8V-16H-2Z'],
    tundra:['#436582','#89c7df','M-26 6L-17 -16L-9 -9L3 -38L13 -12L20 -20L26 6Z','M3 -38L-9 -9L-5 -5L3 -15L10 -9Z M-26 6L-17 -16L-18 3Z']
};
const paths=new Map();
function path(d){if(!paths.has(d))paths.set(d,new Path2D(d));return paths.get(d);}
export function symbol(c,id,x,y,k){
    const [base,light,a,b]=motifs[id]||motifs.forest;
    c.save();c.translate(x,y);c.scale(k,k);c.fillStyle=base;c.fill(path(a));c.fillStyle=light;c.fill(path(b));c.restore();
}
const marks={
    elite_warden:'M-72 -24L-29 -18L-15 1L6 -3L30 23L71 13M6 -3L27 -22L40 -19',
    reaper:'M-45 18Q-10 -40 42 -23Q-10 -21 -45 18M-29 32Q0 -14 52 -12',
    necromancer:'M0 -38L32 18H-32ZM0 39L-32 -18H32Z',
    void_lord:'M-87 -6L-24 2L12 -15L3 -2L72 10L6 5L-13 18L-11 7Z',
    ice_queen:'M-40 0H40M-28 -9L-18 0L-28 9M28 -9L18 0L28 9',
    chrono_lich:'M0 -27V0L16 12M0 -42V-33M42 0H33M0 42V33M-42 0H-33'
};
export function updateDomain(g,dt){
    const active=g.enemies.find(e=>(e.boss||e.elite)&&!e.chestBoss&&e.hp>0);
    const elite=!g._eliteSpawned && g.gameTime>=90 && g.gameTime<150;
    const left=elite?150-g.gameTime:g.warning?.left;
    const id=active?.id||(left<=60?(elite?'elite_warden':g.warning.boss.id):null);
    const target=active?1:1-left/60;
    if(g.domain&&g.domain.id!==id){g.domain.k-=dt*0.65;if(g.domain.k<=0)g.domain=null;}
    else if(id)g.domain={id,k:Math.min(target,(g.domain?.k||0)+dt)};
    g.hurtFlash=Math.max(0,g.hurtFlash-dt);
    const hp=g.player.hp/g.player.maxHp;
    if(hp<=0.3&&g.gameTime>=g.nextBeat){
        g.audio.tone({freq:78,dur:0.26,sweep:-30,type:'sine',volume:0.26});g.nextBeat=g.gameTime+0.44+hp*2.6;
    }
}
export function drawTerrain(c,g){
    const x=g.camera.worldX,y=g.camera.worldY;
    c.save();c.globalAlpha=0.68;
    for(let i=0;i<34;i++) {
        const a=(i*173)%w,b=(i*141)%h;
        symbol(c,g.stageId,x+(i<20?a:i%2?14:w-14),y+(i<20?(i%2?28:h-6):b),0.86+0.22*Math.sin(i*3.8));
    }
    c.restore();
    if(!g.domain)return;
    const {id,k}=g.domain, time=g._reducedMotion()?0:g.gameTime;
    c.save();c.strokeStyle=c.fillStyle=bossColors[id];c.lineWidth=2;
    for(let i=0;i<55;i++){
        const sx=(i*733%1489)-110,sy=(i*317%953)-50;
        c.save();c.translate(x+sx,y+sy);c.rotate(i*4.21);c.globalAlpha=k*0.18;
        if(i%3===0){c.stroke(path(marks[id]));
            if(id==='void_lord')c.fill(path(marks[id]));
            if(id==='ice_queen')for(let j=0;j<2;j++){c.rotate(tau/6);c.stroke(path(marks[id]));}
            if(id==='chrono_lich'||id==='necromancer'){c.beginPath();c.arc(0,0,38,0,tau);c.stroke();}
        }
        c.restore();c.globalAlpha=k*0.43;
        c.save();c.translate(x+sx+9*Math.cos(time+i),y+(sy+900+(id==='ice_queen'?1:-1)*time*(8+i%12))%900);c.rotate(time+i);c.fillRect(-2,-2,id==='void_lord'?8:3,id==='reaper'?10:4);c.restore();
    }
    c.restore();
}
export function danger(c,g){
    const hp=g.player.hp/g.player.maxHp;
    if(hp>0.3&&!g.hurtFlash)return;
    const pulse=g._reducedMotion()?0:Math.pow(Math.max(0,Math.cos((g.nextBeat-g.gameTime)*tau/(0.44+hp*2.6))),4);
    const grad=c.createRadialGradient(w/2,h/2,220,w/2,h/2,674);
    grad.addColorStop(0,'#bc002500');grad.addColorStop(1,'#fe0c35');
    c.save();c.fillStyle=grad;c.globalAlpha=Math.min(0.85,g.hurtFlash*2+(hp<=0.3?(0.14+(0.3-hp)*1.2)*(1+pulse):0));c.fillRect(0,0,w,h);c.restore();
}
