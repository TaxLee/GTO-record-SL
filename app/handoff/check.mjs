// Pocket v1.7.1 portable acceptance runner. Read-only except npm build -> dist/.
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const mode = process.argv[2] ?? 'integrity'
if (!['integrity','web','solver','all'].includes(mode)) {
  console.error('node handoff/check.mjs integrity | web | solver | all')
  process.exit(2)
}
function run(cmd,args,extra={}) {
  console.log('>',cmd,...args)
  const r = spawnSync(cmd,args,{stdio:'inherit',env:{...process.env,...extra}})
  if(r.error) throw r.error
  if(r.status!==0) process.exit(r.status||1)
}
function integrity(){
  const files = JSON.parse(fs.readFileSync('handoff/baseline.json','utf8')).files
  assert.equal(Object.keys(files).length,919)
  const problems=[]
  for (const [name,digest] of Object.entries(files)){
    const p=path.resolve(name)
    if(path.relative(root,p).startsWith('..')||!fs.existsSync(p)||!fs.lstatSync(p).isFile()||
       createHash('sha256').update(fs.readFileSync(p)).digest('hex')!==digest) problems.push(name)
  }
  if (problems.length) {
    console.error('与交接基线不同的应用文件', problems)
    process.exit(1)
  }
  console.log('919 个应用及求解文件与 v1.7.1 源提交一致')
}
function web(){
  if(!fs.existsSync('node_modules/tsx') || !fs.existsSync('handoff/qa/node_modules/jsdom')){
    console.error('请先分别执行 npm ci 及 npm ci --prefix handoff/qa')
    process.exit(2)
  }
  const npm = process.platform==='win32'?'cmd.exe':'npm'
  const prefix = process.platform==='win32'?['/d','/c','npm']:[]
  run(npm,[...prefix,'test'])
  run(npm,[...prefix,'run','build'])
  run(process.execPath,['--import','tsx','handoff/bank.mjs'])
  run(process.execPath,['--test','tests/flows.cjs'],{NODE_PATH:path.resolve('handoff/qa/node_modules')})
}
function solver(){
  for(const file of ['native/check_saved17.py','verify17.py']) {
    run(process.env.PYTHON || 'python',['-B','solver/full17/'+file],{
      OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',PYTHONOPTIMIZE:''
    })
  }
}
if(mode==='integrity'||mode==='all') integrity()
if(mode==='web'||mode==='all') web()
if(mode==='solver'||mode==='all') solver()
console.log('Pocket',JSON.parse(fs.readFileSync('package.json','utf8')).version,'OK',mode)
