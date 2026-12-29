const palette = [[27,34,50],[191,245,104],[135,167,255],[255,157,121]]
function viewer(selector, frames, captions, modes) {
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
  show(3)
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

const search = document.querySelector('input')
const results = document.querySelector('#results')
function render() {
  const query = search.value.trim().toLowerCase()
  const matches = signatures.filter(([module, sig]) =>
    ('gazo.' + module + '.' + sig).toLowerCase().includes(query))
  results.replaceChildren()
  for (const [module, sig, line] of matches) {
    const a = document.createElement('a')
    a.href = 'https://github.com/ks250206/gazo/blob/main/src/' + module + '.shiki#L' + line
    const name = document.createElement('b')
    name.textContent = module + '.'
    a.append(name, sig)
    results.append(a)
  }
  document.querySelector('#count').textContent = matches.length + ' 件'
}
search.addEventListener('input', render)
render()
