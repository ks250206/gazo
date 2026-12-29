const palette = [[27,34,50],[191,245,104],[135,167,255],[255,157,121]]
function viewer(selector, frames, captions, modes, initial=3) {
  const root = document.querySelector(selector)
  const canvas = root.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const buttons = root.querySelectorAll('button')
  function show(stage) {
    const pixels = frames[stage]
    const peak = Math.max(...pixels)
    const frame = ctx.createImageData(canvas.width, canvas.height)
    pixels.forEach((value, i) => {
      const t = value / peak
      let rgb = palette[0]
      if (modes[stage] === 'gray') rgb = rgb.map(v => v + t * (232 - v))
      if (modes[stage] === 'heat') rgb = [27+186*t*t,34+217*t,50+183*Math.sqrt(t)]
      if (modes[stage] === 'labels') rgb = palette[value]
      frame.data.set([...rgb, 255], 4*i)
    })
    ctx.putImageData(frame, 0, 0)
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === stage))
    root.querySelector('figcaption').textContent = captions[stage]
  }
  buttons.forEach((button, i) => button.addEventListener('click', () => show(i)))
  show(initial)
}

viewer('#vision', gallery.images.map(s => Uint8Array.from(atob(s), c => c.charCodeAt(0))), [
  '合成画像　/　背景に小さな点を追加',
  'Sobel　/　濃淡の変化が大きいほど明るく表示',
  '大津法　/　背景の点も前景に残る',
  '10画素未満を除去　/　8近傍で3領域を検出'
], ['gray','heat','labels','labels'])
viewer('#circles', planes, [
  '合成画像　/　1画素の一辺は 2 単位',
  '4近傍　/　1 領域・561 画素',
  '背景までの距離　/　明るいほど中心に近い',
  '2 領域　/　286 画素 ・ 275 画素'
], ['gray','labels','heat','labels'])

for (const [id, area, feret, circularity, euler] of gallery.shapes) {
  const row = document.querySelector('tbody').insertRow()
  for (const v of [id, area, feret, circularity, euler]) row.insertCell().textContent = v
  row.firstChild.style.borderLeft = '8px solid rgb(' + palette[id].join(',') + ')'
}

const search = document.querySelector('#query')
const scope = document.querySelector('#scope')
const kind = document.querySelector('#kind')
const results = document.querySelector('#results')
const moduleName = item => item.path.split('.').length===2 ? 'gazo' : item.path.split('.')[1]
for (const name of [...new Set(apiIndex.map(moduleName))].sort()) {
  scope.add(new Option(name==='gazo'?'gazo（ルート）':name, name))
}
function render() {
  const terms = search.value.toLowerCase().trim().split(/\s+/)
  const matches = apiIndex.filter(item => {
    if ((scope.value && scope.value!==moduleName(item)) || (kind.value && kind.value!==item.kind)) return false
    const words = [item.path, ...item.aliases, item.desc, item.signature].join(' ').toLowerCase()
    return terms.every(q=>words.includes(q))
  })
  results.replaceChildren()
  results.scrollTop = 0
  const fragment = document.createDocumentFragment()
  for (const {path,kind,signature,module,line,desc,aliases} of matches) {
    const a = document.createElement('a')
    a.href = 'https://github.com/ks250206/gazo/blob/main/src/' + module + '.shiki#L' + line
    const name = document.createElement('b')
    name.textContent = path
    const tag = document.createElement('small')
    tag.textContent = kind==='fn' ? '関数' : kind==='struct' ? '構造体' : '列挙型'
    a.append(name,tag)
    if (desc) {
      const summary = document.createElement('span')
      summary.textContent = desc
      a.append(summary)
    }
    if (aliases.length) a.append(document.createElement('br'),aliases.join(', '))
    const code = document.createElement('code')
    code.textContent = signature
    a.append(code)
    fragment.append(a)
  }
  if (!matches.length) results.textContent = '一致する項目がありません。検索語を短くするか、絞り込みを解除してください。'
  results.append(fragment)
  document.querySelector('#count').textContent = matches.length + ' 件'
}
for (const el of [search,scope,kind]) el.addEventListener('input', render)
document.querySelector('#reset').addEventListener('click',()=>{
  search.value=scope.value=kind.value=''
  render()
  search.focus()
})
render()

for (const {name,ms,rss} of gallery.performance) {
  const row=document.createElement('div')
  row.className='timing'
  const delta = rss[1]-rss[0]
  const heading=document.createElement('h3')
  heading.textContent = name+'　'+(ms[0]/ms[1]).toFixed(1)+' 倍'
  row.append(heading)
  for (const [i,value] of ms.entries()) {
    const line=document.createElement('div')
    const bar=document.createElement('i')
    bar.style.width=(100*value/Math.max(...ms))+'%'
    const track=document.createElement('span')
    track.append(bar)
    line.append(i?'v1.0':'v0.9',track,value.toLocaleString('ja-JP')+' ms')
    row.append(line)
  }
  const label=document.createElement('small')
  label.textContent = 'ピーク RSS　'+rss.join(' → ')+' MiB（'+(delta>=0?'+':'')+delta.toFixed(2)+' MiB）'
  row.append(label)
  document.querySelector('#timings').append(row)
}

// The two frames and all correspondences come from the Shiki example.
// The controls only select which pairs to draw.
function matchingDemo() {
  const root = document.querySelector('#matching')
  const canvas = root.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const controls = root.querySelectorAll('button')
  const {pairs, inliers, model} = gallery
  const frames = gallery.frames.map(s => Uint8Array.from(atob(s), c => c.charCodeAt(0)))
  const captions = [
    '左が元画像、右が移動後の画像',
    '対応候補 ' + pairs.length + ' 組　/　緑は一致、オレンジは外れ値',
    inliers.length + ' 組が一致　/　右に ' + model[2] + ' px、下に ' + model[3] + ' px',
    '全体の移動から外れた ' + (pairs.length - inliers.length) + ' 組'
  ]
  function show(stage) {
    ctx.clearRect(0,0,canvas.width,canvas.height)
    frames.forEach((pixels, i) => {
      const offset = i * 704
      ctx.fillStyle = '#101625'
      ctx.fillRect(offset, 0, 640, 512)
      pixels.forEach((v,j) => {
        if (v < 30) return
        ctx.fillStyle = 'rgb(' + [48+v*0.3,67+v*0.38,98+v*0.54].join(',') + ')'
        ctx.fillRect(offset+(j%80)*8, Math.floor(j/80)*8, 8, 8)
      })
    })
    pairs.forEach(([x,y,u,v],i) => {
      const good = inliers.includes(i)
      if (!stage || (stage===2 && !good) || (stage===3 && good)) return
      const points = [[8*x+4,8*y+4],[8*u+708,8*v+4]]
      ctx.strokeStyle = ctx.fillStyle = good ? '#bff568' : '#ff9569'
      ctx.setLineDash(good ? [] : [11,9])
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(...points[0])
      ctx.lineTo(...points[1])
      ctx.stroke()
      for (const point of points) {
        ctx.beginPath()
        ctx.arc(...point, 8, 0, Math.PI*2)
        ctx.fill()
      }
    })
    controls.forEach((b,i) => b.setAttribute('aria-pressed',i===stage))
    root.querySelector('figcaption').textContent=captions[stage]
  }
  controls.forEach((b,i) => b.addEventListener('click',()=>show(i)))
  show(2)
}
matchingDemo()

// The Shiki sample supplies the registered image. This view only colors
// agreements and differences; the metrics use unquantized input values.
function alignmentDemo() {
  const { registration: r, frames } = gallery
  const root = document.querySelector('#alignment')
  const ctx = root.querySelector('canvas').getContext('2d')
  const buttons = root.querySelectorAll('button')
  const [base, moving, aligned] = [...frames, r.aligned].map(s =>
    Uint8Array.from(atob(s), c => c.charCodeAt(0)))
  const labels = [
    '白は一致、緑は基準画像、青は比較画像',
    '補正後はリングだけに差が残ります',
    '左は移動後の画像、右は位置を戻した画像',
    '基準画像は左右共通です'
  ]
  function show(mode) {
    const output = ctx.createImageData(168, 64)
    for (const [side, image] of [moving, aligned].entries()) {
      image.forEach((value, i) => {
        const a = Math.max(0, base[i] - 8) / 247
        const b = Math.max(0, value - 8) / 247
        let shared = Math.min(a,b)
        let green = a - shared, blue = b - shared
        if (mode === 1) shared = 0
        if (mode >= 2) {
          shared = mode === 2 ? b : a
          green = blue = 0
        }
        const rgb = [16,22,37].map((v, c) => v + (245-v)*shared +
          (palette[1][c]-v)*green + (palette[2][c]-v)*blue)
        const offset = Math.floor(i / 80)*168 + i%80 + side*88
        output.data.set([...rgb,255], 4*offset)
      })
    }
    ctx.putImageData(output,0,0)
    buttons.forEach((b,i) => b.setAttribute('aria-pressed', i===mode))
    root.querySelector('figcaption').textContent = labels[mode]
  }
  document.querySelector('#error-value').textContent =
    r.before.toFixed(4) + ' → ' + r.after.toFixed(4)
  document.querySelector('#overlap').textContent =
    r.overlap.toLocaleString('ja-JP') + ' 画素 ・ ' + ((1-r.after/r.before)*100).toFixed(1) + '% 減少'
  buttons.forEach((b,i) => b.addEventListener('click',()=>show(i)))
  show(0)
}
alignmentDemo()

// All coordinates, RGB values and mask pixels are produced by gazo.
function augmentationDemo() {
  const root = document.querySelector('#augmentation')
  const ctx = root.querySelector('canvas').getContext('2d')
  const buttons = root.querySelectorAll('button')
  const tmp = document.createElement('canvas')
  tmp.width = 64
  tmp.height = 48
  const pixels = tmp.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.scale(8, 8)
  function panel(frame, offset, binary) {
    const raw = atob(binary ? frame.mask : frame.rgb)
    const image = pixels.createImageData(64,48)
    for (let i = 0; i < 64*48; i++) {
      const rgb = binary ? (raw.charCodeAt(i) ? palette[1] : [13,26,42]) :
        [0,1,2].map(c => raw.charCodeAt(3*i+c))
      image.data.set([...rgb,255], i*4)
    }
    pixels.putImageData(image,0,0)
    ctx.save()
    ctx.translate(offset,0)
    ctx.drawImage(tmp,0,0)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 0.48
    for (const [l,t,r,b] of frame.boxes) ctx.strokeRect(l,t,r-l,b-t)
    ctx.fillStyle = '#101625'
    for (const [x,y] of frame.points) {
      ctx.beginPath()
      ctx.arc(x+0.5,y+0.5,1.35,0,Math.PI*2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }
  function show(i) {
    const mask = i === 3
    const frame = gallery.augmentation[mask ? 2 : i+1]
    panel(gallery.augmentation[0], 0, mask)
    panel(frame, 68, mask)
    root.querySelector('figcaption').textContent = mask ?
      'seed 42　緑は前景の二値マスク' : '白枠は物体の範囲、丸印はキーポイント'
    buttons.forEach((b,j) => b.setAttribute('aria-pressed',i===j))
  }
  buttons.forEach((b,i) => b.addEventListener('click',()=>show(i)))
  show(1)
}
augmentationDemo()

function volumeDemo() {
  const root = document.querySelector('#volume')
  const ctx = root.querySelector('canvas').getContext('2d')
  const buttons = root.querySelectorAll('button')
  const slider = root.querySelector('input')
  const v = gallery.volume
  const ids = atob(v.ids)
  const pixels = atob(v.pixels)
  const colors = [null,[179,241,99],[131,177,255],[255,158,112]]

  // Draw visible voxel faces back to front along the positive XYZ diagonal.
  function scene() {
    function position(x,y,z) { return [407+13*(x-y),163+6*(x+y)-13*z] }
    function polygon(points,fill,stroke) {
      ctx.beginPath()
      for (const p of points) ctx.lineTo(...position(...p))
      if (fill) {
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
      }
      ctx.strokeStyle = stroke
      ctx.stroke()
    }
    ctx.lineWidth = 1.4
    for (let x=0; x<=40; x+=4) polygon([[x,0,0],[x,28,0]],null,'#3a475e')
    for (let y=0; y<=28; y+=4) polygon([[0,y,0],[40,y,0]],null,'#3a475e')
    function face(id,tone,points) {
      const color = 'rgb('+colors[id].map(x=>Math.round(x*tone)).join(',')+')'
      polygon(points,color,color)
    }
    for (let z=0; z<16; z++) for (let y=0; y<28; y++) for (let x=0; x<40; x++) {
      const i = (z*28+y)*40+x
      const id = ids.charCodeAt(i)
      if (!id) continue
      const a=x+1, b=y+1, c=z+1
      if (a===40 || !ids.charCodeAt(i+1)) face(id,0.56,[[a,y,z],[a,b,z],[a,b,c],[a,y,c]])
      if (b===28 || !ids.charCodeAt(i+40)) face(id,0.8,[[x,b,z],[a,b,z],[a,b,c],[x,b,c]])
      if (c===16 || !ids.charCodeAt(i+1120)) face(id,1,[[x,y,c],[a,y,c],[a,b,c],[x,b,c]])
    }
  }
  function show(mode) {
    ctx.clearRect(0,0,970,610)
    const z = +slider.value
    if (!mode) scene()
    else {
      const data = mode===1 ? pixels.slice(z*1120,(z+1)*1120) : atob(mode===2?v.maximum:v.mean)
      for (let i=0; i<1120; i++) {
        const t = data.charCodeAt(i)/255
        ctx.fillStyle = 'rgb('+[15+182*t,22+226*t,38+85*t].join(',')+')'
        ctx.fillRect(65+21*(i%40),11+21*Math.floor(i/40),21,21)
      }
    }
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===mode))
    root.querySelector('output').textContent = 'Z = '+z
    root.querySelector('figcaption').textContent = [
      '3 領域　/　'+v.regions.map(r=>r[1].toLocaleString('ja-JP')).join('・')+' ボクセル',
      'XY 断面　/　16 枚中 '+(z+1)+' 枚目',
      '最大値投影　/　各位置の最も明るい値',
      '平均値投影　/　表示用に明るさを調整'
    ][mode]
  }
  buttons.forEach((b,i)=>b.addEventListener('click',()=>show(i)))
  slider.addEventListener('input',()=>show(1))
  show(0)
}
volumeDemo()
viewer('#frequency', gallery.volume.frequency.map(s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))), [
  '4画素周期の縦縞を追加',
  '対数パワー　/　中央が直流成分',
  '帯域阻止後　/　縦縞を軽減',
  '処理前後の差の絶対値'
], ['gray','heat','gray','heat'], 0)
document.querySelector('#mae').textContent = gallery.volume.errors.map(n=>n.toLocaleString('ja-JP')).join(' → ')
