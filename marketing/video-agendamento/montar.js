// Monta o vídeo de 25 s: node montar.js saida.mp4 [segundos,para,fotos]
// Cenas reais: ponha cena-1.mp4 … cena-5.mp4 em cenas-reais/ (verticais). O que faltar sai como cartão de marcação.
const { chromium } = require('playwright');const { execFileSync, spawn } = require('child_process');const fs=require('fs'),path=require('path');
const D=__dirname,FPS=30,T=25,out=process.argv[2],fotos=process.argv[3]?.split(',').map(Number),LINK_Y=+process.env.LINK_Y||441;
(async()=>{const tmp=fs.mkdtempSync('/tmp/video-');const real={};
 for(const [a,b,n] of [[0,2.2,1],[10,11.6,2],[14,15.6,3],[18,20,4],[20,22,5]]){const f=path.join(D,'cenas-reais',`cena-${n}.mp4`);if(!fs.existsSync(f))continue;fs.mkdirSync(`${tmp}/${n}`);execFileSync('ffmpeg',['-v','error','-i',f,'-t',String(b-a),'-r',String(FPS),'-vf','scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920','-q:v','2',`${tmp}/${n}/%03d.jpg`]);real[n]=[a,b,fs.readdirSync(`${tmp}/${n}`).length]}
 const b=await chromium.launch({args:['--allow-file-access-from-files']});const W=fotos?1:4,N=FPS*T;const pages=await Promise.all([...Array(W)].map(async()=>{const p=await b.newPage({viewport:{width:1080,height:1920}});await p.addInitScript(y=>{window.LINK_Y=y},LINK_Y);await p.goto('file://'+D+'/video.html');await p.evaluate(()=>precarrega);return p}));
 const foto=async(p,i,arq)=>{const t=i/FPS;const r=Object.entries(real).find(([,[a,z]])=>t>=a&&t<z);const im=r?`file://${tmp}/${r[0]}/${String(Math.min(r[1][2],Math.floor((t-r[1][0])*FPS)+1)).padStart(3,'0')}.jpg`:null;await p.evaluate(([t,im])=>quadro(t,im),[t,im]);await p.screenshot({path:arq,type:'jpeg',quality:93})};
 if(fotos){for(const s of fotos)await foto(pages[0],Math.round(s*FPS),`${out}-${s}.jpg`);return b.close()}
 let i=0;await Promise.all(pages.map(async p=>{while(i<N){const k=i++;await foto(p,k,`${tmp}/q${String(k).padStart(4,'0')}.jpg`)}}));await b.close();
 execFileSync('python3',[D+'/som.py',tmp+'/som.wav']);
 execFileSync('ffmpeg',['-v','error','-y','-framerate',String(FPS),'-i',tmp+'/q%04d.jpg','-i',tmp+'/som.wav','-vf','scale=in_range=pc:out_range=tv,format=yuv420p','-c:v','libx264','-crf','18','-preset','medium','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',out]);fs.rmSync(tmp,{recursive:true})})().catch(e=>{console.error(e);process.exit(1)});
