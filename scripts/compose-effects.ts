// Rebuild the original cue bank with node --import tsx scripts/compose-effects.ts (FFmpeg on PATH).
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {effects,renderEffect,type Effect} from '../app/game-ui/battle-audio'

const rate=32000
const data=Buffer.alloc(44+Object.keys(effects).length*rate*1.5*2)
data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8)
data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22)
data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*2,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34)
data.write('data',36);data.writeUInt32LE(data.length-44,40)
const sink={createBuffer: (_:number,n:number)=>{const raw=new Float32Array(n); return {getChannelData:()=>raw} as unknown as AudioBuffer}}
let offset=44
for(const kind of Object.keys(effects) as Effect[]){
  for(const x of renderEffect(sink,kind).getChannelData(0)){data.writeInt16LE(Math.round(32767*x),offset);offset+=2}
}
const dir=mkdtempSync(join(tmpdir(),'ink-effects-')), file=join(dir,'cues.wav')
try{
  writeFileSync(file,data)
  execFileSync('ffmpeg',['-loglevel','error','-y','-i',file,'-c:a','libmp3lame','-q:a','2',
    '-metadata','title=墨阵 · 牌桌动作音效','-metadata','artist=墨阵三国杀 · 原创音效',
    fileURLToPath(new URL('../public/audio/actions.mp3',import.meta.url))])
}finally{rmSync(file,{force:true});rmSync(dir,{recursive:true})}
