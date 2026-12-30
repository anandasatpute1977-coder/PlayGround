
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9c8c8');
scene.fog = new THREE.FogExp2('#a9c8c8', 0.00165);
const camera = new THREE.PerspectiveCamera(57, innerWidth / innerHeight, 0.1, 900);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
const hemi = new THREE.HemisphereLight('#e7f4ed', '#687b67', 2.05); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff0d4', 3.2); sun.position.set(-38, 70, 32); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -48; sun.shadow.camera.right = 48; sun.shadow.camera.top = 58; sun.shadow.camera.bottom = -58; sun.shadow.bias = -.0005; scene.add(sun);
const mat = (color, roughness = .82, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
const mats = { grass: mat('#8cad83'), road: mat('#525b59', .96), edge: mat('#e0d9c2'), line: mat('#f3e8c5'), trunk: mat('#76634f'), leafA: mat('#537c62'), leafB: mat('#78976c'), leafC: mat('#9aa878'), buildingA: mat('#d9c8a9'), buildingB: mat('#c4b8a0'), roof: mat('#8f7562'), window: mat('#71908e', .32), tire: mat('#222828', .94), rim: mat('#c0c6b8', .38, .55), glass: mat('#91b1ad', .24, .12), white: mat('#f4efda', .35), black: mat('#262c2b'), red: mat('#e2735a'), yellow: mat('#e9c576') };
const carSpecs = [
 { name:'GT COUPE',type:'SPORT',color:'#e47552',speed:218,width:1.8,height:.78 },
 { name:'TRAIL X',type:'OFF-ROAD',color:'#d8b558',speed:184,width:2,height:1.13 },
 { name:'VOLT RS',type:'ELECTRIC',color:'#80a9a0',speed:232,width:1.85,height:.76 },
 { name:'RANGER',type:'UTILITY',color:'#879b72',speed:196,width:2,height:1.16 }
];
let selectedCar=0, running=false, paused=false, cameraMode=0, night=false, raining=false;
let speed=0, topSpeed=0, distance=0, lateral=0, steer=0, yaw=0, damage=0, frameTime=0, toastTimer=0, lastCheckpoint=0;
const keys=new Set(); const clock=new THREE.Clock();
function box(parent,size,material,pos,cast=true){const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size),material);mesh.position.set(...pos);mesh.castShadow=cast;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function cylinder(parent,radiusTop,radiusBottom,height,material,pos,segments=7){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radiusTop,radiusBottom,height,segments),material);mesh.position.set(...pos);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function makeCar(spec,isPlayer=false){
 const root=new THREE.Group(),shell=new THREE.Group();root.add(shell);const paint=mat(spec.color,.3,.18),w=spec.width,h=spec.height;
 box(shell,[w,.42,3.65],paint,[0,h*.53,0]);box(shell,[w*.91,.21,.85],paint,[0,h*.76,-1.28]);
 const cabin=box(shell,[w*.73,h*.62,1.68],mats.glass,[0,h+.09,.12]);cabin.material=new THREE.MeshStandardMaterial({color:'#7fa5a4',roughness:.25,metalness:.12,flatShading:true});
 box(shell,[w*.78,.12,.5],paint,[0,h*.8,1.08]);box(shell,[w*.95,.18,.42],paint,[0,h*.57,1.65]);box(shell,[w*.98,.13,.32],mats.black,[0,h*.46,-1.82]);
 for(const x of [-w*.32,w*.32]){box(shell,[.31,.12,.1],mats.white,[x,h*.58,-1.83],false);box(shell,[.28,.12,.1],mats.red,[x*1.06,h*.58,1.84],false);}
 if(isPlayer||spec.name==='GT COUPE'){box(shell,[w*1.06,.08,.74],paint,[0,h*1.05,1.57]);for(const x of [-w*.36,w*.36])box(shell,[.1,.2,.1],mats.black,[x,h*.91,1.55]);}
 const wheels=[];for(const x of [-w*.53,w*.53])for(const z of [-1.12,1.17]){const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.39,.39,.22,10),mats.tire);wheel.rotation.z=Math.PI/2;wheel.position.set(x,.39,z);wheel.castShadow=true;shell.add(wheel);wheels.push(wheel);const rim=new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,.235,8),mats.rim);rim.rotation.z=Math.PI/2;rim.position.copy(wheel.position);shell.add(rim);}
 root.userData={shell,wheels,spec};return root;
}
const ground=new THREE.Mesh(new THREE.PlaneGeometry(1600,1800),mats.grass);ground.rotation.x=-Math.PI/2;ground.position.y=-.25;ground.position.z=-730;ground.receiveShadow=true;scene.add(ground);
const mountainMat=[mat('#91a89a'),mat('#80988d'),mat('#a8b7a3')];
for(let i=0;i<13;i++){const height=28+(i%5)*8,width=70+(i%4)*24,mountain=new THREE.Mesh(new THREE.ConeGeometry(width,height,5),mountainMat[i%3]);mountain.position.set((i-6)*47,height/2-3,-300-(i%3)*75);mountain.rotation.y=(i%4)*.3;mountain.receiveShadow=true;scene.add(mountain);}
function roadCenter(progress){return Math.sin(progress*.00068)*18+Math.sin(progress*.0017+1.3)*5;}
function roadSlope(progress){return .01224*Math.cos(progress*.00068)+.0085*Math.cos(progress*.0017+1.3);}
const CHUNK=34,CHUNK_COUNT=42,chunks=[];
function seeded(seed){let x=seed|0;return()=>{x=(x*1664525+1013904223)|0;return(x>>>0)/4294967296;};}
function makeTree(parent,x,z,r){const h=2.5+r()*3.5,width=.75+r()*.75;cylinder(parent,.16,.26,h*.46,mats.trunk,[x,h*.23,z],5);const crown=new THREE.Mesh(new THREE.ConeGeometry(width,h*.72,5),[mats.leafA,mats.leafB,mats.leafC][Math.floor(r()*3)]);crown.position.set(x,h*.68,z);crown.rotation.y=r()*2;crown.castShadow=true;parent.add(crown);}
function makeBuilding(parent,x,z,r){const sx=3+r()*4,sy=3+r()*5,sz=3+r()*4,b=box(parent,[sx,sy,sz],r()>.5?mats.buildingA:mats.buildingB,[x,sy/2,z]);const roof=new THREE.Mesh(new THREE.ConeGeometry(sx*.72,1.5,4),mats.roof);roof.position.set(x,sy+.65,z);roof.rotation.y=Math.PI/4;parent.add(roof);box(parent,[.72,.9,.06],mats.window,[x-sx*.22,sy*.58,z-sz/2-.035],false);box(parent,[.72,.9,.06],mats.window,[x+sx*.22,sy*.58,z-sz/2-.035],false);}
function buildChunk(index){const group=new THREE.Group();scene.add(group);const road=new THREE.Mesh(new THREE.PlaneGeometry(10.5,CHUNK),mats.road);road.rotation.x=-Math.PI/2;road.position.y=.015;road.receiveShadow=true;group.add(road);
 for(const x of [-5.65,5.65]){const verge=new THREE.Mesh(new THREE.PlaneGeometry(1,CHUNK),mats.edge);verge.rotation.x=-Math.PI/2;verge.position.set(x,.018,0);group.add(verge);}
 for(const x of [-1.76,1.76]){const stripe=new THREE.Mesh(new THREE.PlaneGeometry(.12,2.3),mats.line);stripe.rotation.x=-Math.PI/2;stripe.position.set(x,.027,0);group.add(stripe);}
 const rng=seeded(index*127+211);for(let j=0;j<5;j++){const z=-CHUNK/2+3+j*6.3;for(const side of [-1,1]){const x=side*(9+rng()*7);if(rng()<.18)makeBuilding(group,x,z,rng);else makeTree(group,x,z,rng);if(rng()>.55)makeTree(group,x+side*(3+rng()*3),z+3,rng);}}
 chunks.push({group,index});}
for(let i=0;i<CHUNK_COUNT;i++)buildChunk(i);
const player=makeCar(carSpecs[0],true);scene.add(player);
const traffic=[];
function addTraffic(progress,offset,color='#d7e2d4'){const car=makeCar({name:'TRAFFIC',color,width:1.8,height:.76},false);car.scale.setScalar(.91);car.userData.ai={progress,offset,speed:17+Math.random()*18};scene.add(car);traffic.push(car);}
for(let i=0;i<7;i++)addTraffic(90+i*95,[-2.7,2.7][i%2],['#e6e1d1','#668477','#cb8368','#d2bd84'][i%4]);

const rainGroup = new THREE.Group(); scene.add(rainGroup);
const rainGeo = new THREE.BufferGeometry();
const rainPositions = new Float32Array(540 * 3);
for (let i = 0; i < 540; i++) { rainPositions[i * 3] = (Math.random() - .5) * 90; rainPositions[i * 3 + 1] = Math.random() * 38; rainPositions[i * 3 + 2] = -Math.random() * 120; }
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: '#dce9e6', size: .11, transparent: true, opacity: .7 })); rainGroup.add(rain); rainGroup.visible = false;

function drawMiniMap() {
  const c = $('minimap'), ctx = c.getContext('2d'); if (!ctx) return;
  ctx.clearRect(0, 0, c.width, c.height); ctx.fillStyle = 'rgba(230,239,222,.08)'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1;
  for (let x = 0; x < c.width; x += 16) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke(); }
  for (let y = 0; y < c.height; y += 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(233,222,193,.8)'; ctx.lineWidth = 9; ctx.beginPath();
  for (let i = -10; i <= 160; i += 4) { const x = 65 + (roadCenter(distance + i) - roadCenter(distance)) * 2.7, y = 88 - i * .53; if (i === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  ctx.stroke(); ctx.strokeStyle = 'rgba(66,78,73,.92)'; ctx.lineWidth = 6; ctx.beginPath();
  for (let i = -10; i <= 160; i += 4) { const x = 65 + (roadCenter(distance + i) - roadCenter(distance)) * 2.7, y = 88 - i * .53; if (i === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  ctx.stroke(); ctx.fillStyle = '#d8f16b'; ctx.beginPath(); ctx.arc(65, 77, 3.3, 0, Math.PI * 2); ctx.fill();
}
function updateMenuCars() {
  const host = $('car-options'); host.innerHTML = '';
  carSpecs.forEach((car, i) => {
    const button = document.createElement('button'); button.className = `car-option${i === selectedCar ? ' selected' : ''}`;
    button.innerHTML = `<span class="car-swatch" style="background:${car.color}"></span><strong>${car.name}</strong><small>${car.type}</small>`;
    button.addEventListener('click', () => { selectedCar = i; $('car-index').textContent = `0${i + 1} / 04`; updateMenuCars(); }); host.appendChild(button);
  });
}
updateMenuCars(); drawMiniMap();
function setToast(message, bonus = '') {
  $('toast').innerHTML = `${message} <span>${bonus}</span>`; $('toast').classList.add('show'); toastTimer = 2.7;
}
function changeCamera() {
  cameraMode = (cameraMode + 1) % 3;
  $('camera-name').textContent = ['CHASE CAM', 'COCKPIT', 'CINEMATIC'][cameraMode];
  setToast(['CHASE CAMERA', 'COCKPIT VIEW', 'CINEMATIC VIEW'][cameraMode]);
}
function togglePause(value = !paused) {
  if (!running) return;
  paused = value; $('pause-overlay').classList.toggle('hidden', !paused);
  $('pause-distance').textContent = `${(distance / 1000).toFixed(1)} KM`;
  $('pause-top-speed').textContent = `${Math.round(topSpeed * 3.6)} KM/H`;
}
function startDrive() {
  if (running) return;
  running = true; paused = false;
  player.userData.shell.children.forEach((child) => { if (child.material?.color?.getHexString() === 'e47552' || child.material?.color?.getHexString() === 'd8b558' || child.material?.color?.getHexString() === '80a9a0' || child.material?.color?.getHexString() === '879b72') child.material = mat(carSpecs[selectedCar].color, .3, .18); });
  $('start-overlay').classList.add('hidden'); $('game-hud').classList.add('active'); $('bottom-hud').classList.add('active');
  const label = carSpecs[selectedCar].name;
  $('mission-name').textContent = `${label} / OPEN DRIVE`; $('mission-detail').textContent = 'FOLLOW THE ROAD · TAKE IT ALL IN';
  setToast('PACIFIC COAST IS YOURS', 'DRIVE SAFE');
}
$('start-btn').addEventListener('click', startDrive);
$('pause-btn').addEventListener('click', () => togglePause());
$('resume-btn').addEventListener('click', () => togglePause(false));
$('garage-btn').addEventListener('click', () => { togglePause(false); running = false; $('start-overlay').classList.remove('hidden'); $('game-hud').classList.remove('active'); $('bottom-hud').classList.remove('active'); });
$('camera-btn').addEventListener('click', changeCamera);
$('sound-toggle').addEventListener('click', () => { $('sound-toggle').classList.toggle('muted'); $('sound-toggle').textContent = $('sound-toggle').classList.contains('muted') ? '×' : '♫'; setToast($('sound-toggle').classList.contains('muted') ? 'AUDIO MUTED' : 'AUDIO ON'); });
window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
  const k = event.key.toLowerCase(); keys.add(k);
  if (k === 'c' && !event.repeat) changeCamera();
  if ((k === 'escape' || k === 'p') && !event.repeat) togglePause();
  if (k === 'n' && !event.repeat) toggleNight();
  if (k === 'r' && !event.repeat) toggleRain();
});
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
document.querySelectorAll('.touch-controls button').forEach(button => {
  const key = button.dataset.key;
  const down = (e) => { e.preventDefault(); keys.add(key); };
  const up = (e) => { e.preventDefault(); keys.delete(key); };
  button.addEventListener('pointerdown', down); button.addEventListener('pointerup', up); button.addEventListener('pointerleave', up); button.addEventListener('pointercancel', up);
});
function toggleNight() {
  night = !night;
  scene.background.set(night ? '#24394d' : '#a9c8c8'); scene.fog.color.set(night ? '#24394d' : '#a9c8c8');
  hemi.intensity = night ? .47 : 2.05; sun.intensity = night ? .38 : 3.2; sun.color.set(night ? '#a8c4ee' : '#fff0d4');
  $('weather-label').textContent = night ? 'BLUE HOUR' : (raining ? 'LIGHT RAIN' : 'CLEAR SKIES'); setToast(night ? 'BLUE HOUR' : 'MORNING LIGHT');
}
function toggleRain() {
  raining = !raining; rainGroup.visible = raining;
  if (raining) { hemi.intensity = Math.min(hemi.intensity, .85); scene.fog.density = .003; } else scene.fog.density = .00165;
  $('weather-label').textContent = raining ? 'LIGHT RAIN' : (night ? 'BLUE HOUR' : 'CLEAR SKIES'); setToast(raining ? 'RAIN ROLLING IN' : 'CLOUDS BREAKING');
}
function readInput() {
  return {
    gas: keys.has('w') || keys.has('arrowup'), brake: keys.has('s') || keys.has('arrowdown'),
    left: keys.has('a') || keys.has('arrowleft'), right: keys.has('d') || keys.has('arrowright'), hand: keys.has(' ') || keys.has('space')
  };
}
function update(dt) {
  if (!running || paused) return;
  const input = readInput();
  const maxKmh = carSpecs[selectedCar].speed;
  const maxSpeed = maxKmh / 3.6;
  if (input.gas) speed += 10.7 * dt;
  else speed -= (input.brake ? 23 : 2.3) * dt;
  if (input.brake && speed < 0) speed = Math.max(speed, -5);
  speed = THREE.MathUtils.clamp(speed, -5, maxSpeed);
  if (input.hand) speed = Math.max(0, speed - 10 * dt);
  const speedRatio = THREE.MathUtils.clamp(Math.abs(speed) / maxSpeed, 0, 1);
  steer = THREE.MathUtils.damp(steer, (input.left ? 1 : 0) - (input.right ? 1 : 0), 5, dt);
  const curve = roadSlope(distance) * Math.max(speed, 1);
  yaw = THREE.MathUtils.damp(yaw, steer * (.7 + speedRatio * .68) - curve * .11, input.hand ? 2 : 4.2, dt);
  lateral += (steer * speed * .42 + Math.sin(yaw) * speed * .28) * dt;
  lateral -= roadSlope(distance) * speed * .53 * dt;
  if (Math.abs(lateral) > 5.2) { speed = Math.max(0, speed - 20 * dt); damage = Math.min(100, damage + dt * 1.8); }
  else damage = Math.max(0, damage - dt * .12);
  const travel = speed * dt;
  distance += travel; topSpeed = Math.max(topSpeed, speed);
  const center = roadCenter(distance);
  const roadY = 0;
  player.position.set(center + lateral, roadY, 0);
  player.rotation.y = -yaw - Math.atan(roadSlope(distance)) * .72;
  player.rotation.z = THREE.MathUtils.damp(player.rotation.z, -steer * speedRatio * .075, 4, dt);
  player.userData.shell.position.y = Math.sin(frameTime * (5 + speedRatio * 6)) * .022 * speedRatio;
  player.userData.shell.rotation.z = THREE.MathUtils.damp(player.userData.shell.rotation.z, -steer * speedRatio * .045, 3, dt);
  for (const wheel of player.userData.wheels) wheel.rotation.x -= speed * dt * 1.1;
  chunks.forEach((chunk) => {
    const target = Math.floor(distance / CHUNK) + chunk.index;
    const z = -(target * CHUNK - distance);
    chunk.group.position.set(roadCenter(target * CHUNK) - center, 0, z);
    if (chunk.group.position.z > 65) chunk.group.position.z -= CHUNK * CHUNK_COUNT;
    if (chunk.group.position.z < -CHUNK * CHUNK_COUNT) chunk.group.position.z += CHUNK * CHUNK_COUNT;
  });
  for (const car of traffic) {
    const ai = car.userData.ai; ai.progress += ai.speed * dt;
    const relative = ai.progress - distance;
    car.position.set(roadCenter(ai.progress) - center + ai.offset, 0, -relative);
    car.rotation.y = -Math.atan(roadSlope(ai.progress));
    for (const wheel of car.userData.wheels) wheel.rotation.x -= ai.speed * dt * 1.1;
    if (Math.abs(relative) < 3.1 && Math.abs(car.position.x - (player.position.x - center)) < 1.7 && speed > 1) {
      speed *= .46; damage = Math.min(100, damage + 22); ai.progress += 45; setToast('EASY THERE', 'DAMAGE +');
    }
  }
  if (raining) {
    const p = rain.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) { p[i + 1] -= 18 * dt; p[i + 2] -= 11 * dt; if (p[i + 1] < 0) p[i + 1] = 32; if (p[i + 2] < -120) p[i + 2] = 0; }
    rain.geometry.attributes.position.needsUpdate = true; rainGroup.position.set(player.position.x, 0, 0);
  }
  const cameraTarget = new THREE.Vector3(player.position.x, .7, 0);
  let desired, look;
  if (cameraMode === 1) {
    desired = new THREE.Vector3(player.position.x, 1.22, -.2); look = new THREE.Vector3(player.position.x + Math.sin(yaw) * 10, .95, -18);
  } else {
    const chase = cameraMode === 2 ? 11 : 8.5;
    desired = new THREE.Vector3(player.position.x - Math.sin(yaw) * 1.1, cameraMode === 2 ? 6.7 : 4.15, chase);
    look = new THREE.Vector3(player.position.x + Math.sin(yaw) * 4, .45, -12 - speedRatio * 3);
  }
  camera.position.lerp(desired, 1 - Math.exp(-dt * (cameraMode === 2 ? 1.8 : 3.6)));
  camera.lookAt(look);
  camera.fov = THREE.MathUtils.damp(camera.fov, 57 + speedRatio * 6, 2, dt); camera.updateProjectionMatrix();
  $('speed').textContent = `${Math.round(Math.abs(speed) * 3.6)}`.padStart(3, '0');
  $('speed-bar').style.width = `${Math.min(100, speedRatio * 100)}%`;
  $('distance').textContent = (distance / 1000).toFixed(1);
  $('drive-mode').textContent = Math.abs(lateral) > 4 ? 'GRAVEL' : input.hand ? 'SLIDE' : speedRatio > .72 ? 'PUSHING' : 'CRUISE';
  $('gear').textContent = speed < 0 ? 'R' : speed < 1 ? 'N' : `D${Math.max(1, Math.min(6, Math.floor(speedRatio * 6) + 1))}`;
  $('next-turn').textContent = `${(2.4 - (distance % 2400) / 1000).toFixed(1)} KM`;
  const checkpoint = Math.floor(distance / 500);
  if (checkpoint > lastCheckpoint && distance > 10) { lastCheckpoint = checkpoint; setToast('CHECKPOINT PASSED', '+ 250 XP'); }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
  if (Math.floor(frameTime * 2) !== Math.floor((frameTime - dt) * 2)) drawMiniMap();
}
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .05); frameTime += dt;
  update(dt);
  if (!running) {
    const t = performance.now() * .00012;
    camera.position.set(Math.sin(t) * 6, 5 + Math.sin(t * .7) * .45, 10.5); camera.lookAt(0, .35, -7);
    player.position.set(Math.sin(t * .65) * 1.8, 0, 0); player.rotation.y = -Math.sin(t * .65) * .16;
    chunks.forEach((chunk, i) => { chunk.group.position.set(roadCenter(i * CHUNK), 0, -(i * CHUNK)); });
  }
  renderer.render(scene, camera);
}
function resize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 700 ? 1.35 : 1.65)); renderer.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);
setTimeout(() => $('loading').classList.add('done'), 650);
animate();
