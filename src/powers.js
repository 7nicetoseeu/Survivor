// Timed world effects share the combat clock. Secondary hits never retrigger their parent.
import { Projectile } from './entities.js';
import { extras } from './run-rules.js';
const tau = Math.PI*2;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function area(g,point,r,damage,pull=0,freeze=0) {
    for(const e of g.spatial.queryRect(point.x,point.y,r)) {
        const d=distance(e,point);
        if(e.hp<=0||d>r)continue;
        if(damage)e.takeDamage(damage, g);
        if(freeze)e.frozen=Math.max(e.frozen||0,freeze);
        if(pull&&d>1&&!e.boss) {const k=Math.min(1,pull/d);e.x+=(point.x-e.x)*k;e.y+=(point.y-e.y)*k;}
    }
}
export function field(g,point,r,damage,color,life=0.35,pull=0,kind='ring') {
    const list=g.fields??=[];
    if(list.length>=160)list.shift();
    list.push({x:point.x,y:point.y,r,damage,color,life,total:life,pull,kind,tick:0});
}
export function special(g,d) {
    const p=g.player, power=d.baseDamage*p.getDamageMult(),r=230*p.getAreaMult();
    switch(d.id){
        case 'trail': field(g,p,62,power,'#ff8039',3,0,'fire'); break;
        case 'wheel': field(g,p,130,power,'#ff6187',4.8,0,'wheel'); break;
        case 'army':break; // summoned on kills
        case 'rift': for(let i=0;i<3;i++)field(g,{x:p.x+155*Math.cos(i*tau/3),y:p.y+155*Math.sin(i*tau/3)},148,power,'#c989ff',3,43,'well');break;
        case 'freeze': {
            const center={x:p.x,y:p.y};area(g,center,r,0,0,1.65);field(g,center,r,0,'#74e6ff',1.65);
            g.effects.schedule(1.65,()=>{area(g,center,r,power);g.effects.attacks.emit('frost',center,r,0.42);});break;
        }
        case 'stop':g.timeStop=3;field(g,p,460,0,'#ffdc79',3,0,'clock');break;
        default:return false;
    }
    return true;
}
export function raise(g,e) {
    if(!g.player.bossSkills.some(s=>s.def.id==='army')||Math.random()>=0.25)return;
    const power=extras.army.baseDamage*g.player.getDamageMult();
    const spirits=g.fields.filter(f=>f.kind==='ghost');
    if(spirits.length>=16){spirits[0].damage+=power; spirits[0].life=7;return;}
    field(g,e,45,power,'#71ffcc',7,0,'ghost');
}
export function tickFields(g,dt) {
    for(let i=g.fields.length-1;i>=0;i--){
        const f=g.fields[i];f.life-=dt;f.tick-=dt;
        if(f.life<0){g.fields.splice(i,1);continue;}
        if(f.kind==='ghost') {
            const q=g.spatial.findNearestEnemy(f.x,f.y,540)||g.player;
            const k=Math.min(1,dt*280/Math.max(1,distance(f,q)));f.x+=(q.x-f.x)*k;f.y+=(q.y-f.y)*k;
        }
        if(f.kind==='wheel'){f.x=g.player.x;f.y=g.player.y;}
        if(f.tick<=0 && (f.damage||f.pull)){
            f.tick=0.28;
            if(f.kind==='wheel')for(let j=0;j<3;j++){
                const a=f.life*4+j*tau/3;area(g,{x:f.x+f.r*Math.cos(a),y:f.y+f.r*Math.sin(a)},66,f.damage);
            }else area(g,f,f.r,f.damage,f.pull);
        }
    }
}
export function renderFields(c,g){
    for(const f of g.fields){
        c.save();c.translate(f.x,f.y);c.rotate(f.life*4);c.strokeStyle=f.color;c.fillStyle=f.color;
        c.globalAlpha=Math.min(1,f.life*4);c.lineWidth=2;
        const r=f.kind==='ghost'?14:f.r;
        c.beginPath();c.arc(0,0,r,0,tau);c.stroke();c.fillStyle=f.color+'22';c.fill();
        if(f.kind==='well'){c.fillStyle='#19092ceb';c.beginPath();c.arc(0,0,r*0.35,0,tau);c.fill();}
        for(let j=0;j<3;j++) {
            c.rotate(tau/3);c.beginPath();c.arc(0,0,r*.8,0,1.45);c.stroke();
            if(f.kind==='wheel'){c.fillStyle='#fff3cd';c.beginPath();c.moveTo(r-19,-44);c.quadraticCurveTo(r+62,4,r-21,48);c.quadraticCurveTo(r+12,3,r-19,-44);c.fill();}
        }
        c.restore();
    }
}
export function shardVolley(g,p,w,count=6) {
    for(let i=0;i<count;i++)g.projectiles.push(new Projectile(p.x,p.y,tau*i/count,{id:'knife',baseRange:340,speed:335,piercing:true},w.getDamage(g.player),w.level,g.player));
}
export function projectileHit(g,s,e) {
    if(s.mutation==null || s.triggered) return;
    s.triggered=true;
    const m=s.mutation;
    if((s.id==='knife'&&m===1)||(s.id==='boomerang'&&m===1)) {
        for(const da of [-0.55,0.55]){
            const child=new Projectile(e.x,e.y,s.angle+da,{id:s.id,speed:410,baseRange:280,piercing:true,boomerang:s.id==='boomerang'},s.damage,s.level,g.player);
            child.hitEnemies.add(e);g.projectiles.push(child);
        }
    }else if(s.id==='knife'&&m===0){
        const q=g.enemies.filter(b=>b!==e&&b.hp>0).sort((a,b)=>distance(e,a)-distance(e,b))[0];
        if(q){const a=Math.atan2(q.y-e.y,q.x-e.x);s.vx=s.speed*Math.cos(a);s.vy=s.speed*Math.sin(a);s.travelDist=0;}
    }else if(s.id==='magic_wand'&&m===1){e.frozen=2;g.effects.attacks.emit('frost',e,50,0.4);}
    else if(s.id==='magic_wand'&&m===2)field(g,e,105,s.damage*0.35,'#be76ff',1.4,32,'well');
    else if(['knife','retro_blaster'].includes(s.id)&&m===2){area(g,e,82,s.damage);field(g,e,82,0,'#ffac55');}
}
