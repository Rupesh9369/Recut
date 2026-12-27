import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
const ff = createRequire(import.meta.url)('ffmpeg-static')
console.log(spawnSync(ff, ['-version']).stdout.toString().split('\n')[0])
fs.writeFileSync('o.cmd', '0.000 colorchannelmixer@o0 aa 1;\n1.000 colorchannelmixer@o0 aa 0.2;\n')
const tries = {
  sendcmd: 'format=rgba,sendcmd=f=o.cmd,colorchannelmixer@o0=aa=1',
  geq: "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*if(lt(T,1),1,0.2)'",
}
for (const [name, chain] of Object.entries(tries)) {
  const run = spawnSync(ff, ['-v', 'verbose', '-y', '-f', 'lavfi', '-i', 'color=white:s=64x64:d=2:r=10', '-f', 'lavfi', '-i', 'color=black:s=64x64:d=2:r=10', '-filter_complex', `[0]${chain}[a];[1][a]overlay`, '-ss', '1.5', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', 'px.raw'])
  console.log(name, 'exit', run.status, 'pixel', fs.existsSync('px.raw') ? fs.readFileSync('px.raw')[0] : 'none')
  console.log(run.stderr.toString().split('\n').filter((l) => /sendcmd|command|error|not/i.test(l)).slice(0, 8).join('\n'))
  fs.rmSync('px.raw', { force: true })
}
