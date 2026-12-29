// Run from repository root with the lines printed by examples/vision on stdin, matching in argv[2], augmentation in argv[3] and volume in argv[4].
import fs from 'node:fs'
import assert from 'node:assert/strict'
const rows = fs.readFileSync(0, 'utf8').trim().split('\n').map(line => JSON.parse(line))
assert.equal(rows.length, 7)
const images = rows.slice(0, 4).map((values, stage) => {
  assert.equal(values.length, 80 * 45)
  const scale = stage < 2 ? 255 / Math.max(...values) : 1
  return Buffer.from(values.map(x => Math.round(x * scale))).toString('base64')
})
const shapes = rows.slice(4).map(row => row.map(x => +x.toFixed(3)))
assert.deepEqual(shapes.map(r=>r[1]), [271,335,317])
const [left,right,model,inliers,aligned,metrics,...pairs] = fs.readFileSync(process.argv[2], 'utf8')
  .trim().split('\n').map(line => JSON.parse(line))
assert.deepEqual(model, [1,0,6,4,0])
assert.ok(inliers.length >= 6 && inliers.length < pairs.length)
assert.deepEqual(inliers, pairs.flatMap(([x,y,u,v],i) => u-x===6 && v-y===4 ? [i] : []))
const frames = [left,right].map(values => {
  assert.equal(values.length, 80 * 64)
  return Buffer.from(values.map(x=>Math.round(x*255))).toString('base64')
})
assert.equal(aligned.length, left.length)
let before = 0, after = 0, overlap = 0
for (let y = 0; y < 60; y++) {
  for (let x = 0; x < 74; x++) {
    const i = y * 80 + x
    assert.ok(Math.abs(aligned[i] - right[i + 4 * 80 + 6]) < 1e-9)
    before += Math.abs(left[i] - right[i])
    after += Math.abs(left[i] - aligned[i])
    overlap++
  }
}
assert.equal(metrics[2], overlap)
assert.ok(after < before && Math.abs(before / overlap - metrics[0]) < 1e-9)
assert.ok(Math.abs(after / overlap - metrics[1]) < 1e-9)
const registration = {
  aligned: Buffer.from(aligned.map(x => Math.round(x * 255))).toString('base64'),
  before: +metrics[0].toFixed(6), after: +metrics[1].toFixed(6), overlap
}
const training = fs.readFileSync(process.argv[3], 'utf8').trim().split('\n').map(line => JSON.parse(line))
assert.equal(training.length, 16)
const augmentation = [null, 7, 42, 123].map((seed, i) => {
  const [rgb, mask, boxes, points] = training.slice(i * 4, i * 4 + 4)
  assert.equal(rgb.length, 64 * 48 * 3)
  assert.equal(mask.length, 64 * 48)
  assert.ok(rgb.every(v => Number.isInteger(v) && v >= 0 && v <= 255))
  assert.ok(mask.every(v => typeof v === 'boolean'))
  assert.equal(boxes.length, 2)
  assert.equal(points.length, 2)
  for (const [j, [x, y]] of points.entries()) {
    const [l,t,r,b] = boxes[j]
    assert.ok(0 <= l && l <= x+0.5 && x+0.5 < r && r <= 64)
    assert.ok(0 <= t && t <= y+0.5 && y+0.5 < b && b <= 48)
    assert.ok(mask[Math.round(y)*64+Math.round(x)])
  }
  return {seed, rgb: Buffer.from(rgb).toString('base64'), mask: Buffer.from(mask).toString('base64'), boxes, points}
})
assert.equal(new Set(augmentation.map(a => a.rgb)).size, 4)
const science = fs.readFileSync(process.argv[4], 'utf8').trim().split('\n').map(line => JSON.parse(line))
assert.equal(science.length, 11)
const [raw, ids, maximum, mean, ...samples] = science
const regions = samples.slice(0,3)
const [noisy, power, filtered, errors] = samples.slice(3)
assert.equal(raw.length, 40*28*16)
assert.equal(ids.length, raw.length)
assert.deepEqual(regions, [[1,1419,894],[2,513,486],[3,257,294]])
for (const [id,count] of regions) assert.equal(ids.filter(x => x===id).length,count)
for (const values of [maximum,mean,noisy,power,filtered]) assert.equal(values.length,1120)
for (let i=0; i<1120; i++) {
  const column = Array.from({length:16}, (_,z) => raw[z*1120+i])
  assert.equal(Math.max(...column),maximum[i])
  assert.ok(Math.abs(column.reduce((s,x)=>s+x,0)/16-mean[i]) < 1e-8)
}
for (const [j,frame] of [noisy,filtered].entries()) {
  const mae = frame.reduce((sum,x,i)=>sum+Math.abs(x-13000-maximum[i]),0)/1120
  assert.ok(Math.abs(errors[j]-mae)<1e-7)
}
assert.ok(errors[1]<errors[0]/3)
const encode = (arr, ceiling=Math.max(...arr)) =>
  Buffer.from(arr.map(x=>Math.max(0,Math.min(255,Math.round(255*x/ceiling))))).toString('base64')
const volume = {
  ids: Buffer.from(ids).toString('base64'), regions,
  pixels: encode(raw,65535), maximum:encode(maximum,65535), mean:encode(mean),
  frequency: [encode(noisy,90000),encode(power.map(Math.log1p)),encode(filtered,90000),
    encode(noisy.map((x,i)=>Math.abs(x-filtered[i])))],
  errors: errors.map(Math.round)
}
const measurements = JSON.parse(fs.readFileSync('bench/results.json','utf8'))
const labels = {box_blur:'ボックス平滑化',sobel:'Sobel 輪郭検出',sauvola:'Sauvola 二値化'}
assert.deepEqual(measurements.before.map(x=>x.case),Object.keys(labels))
const performance = measurements.before.map((a,i)=>{
  const b = measurements.after[i]
  assert.equal(a.case,b.case)
  assert.deepEqual(a.checks,b.checks)
  for (const entry of [a,b]) {
    assert.equal(entry.side,1024)
    for (const key of ['ms','mib']) {
      const samples = entry['samples_'+key].slice().sort((x,y)=>x-y)
      assert.equal(samples.length,3)
      assert.ok(Math.abs(samples[1]-entry[key==='ms'?'ms':'rss_mib'])<0.00501)
    }
  }
  return {name:labels[a.case],ms:[a.ms,b.ms],rss:[a.rss_mib,b.rss_mib]}
})
fs.writeFileSync('docs/data.js',
  '// Generated by scripts/docs.mjs\nconst gallery = ' +
  JSON.stringify({images, shapes, frames, model, inliers, pairs, registration, augmentation, volume, performance}) + '\n')
