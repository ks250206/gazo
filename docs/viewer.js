const canvas = document.querySelector("canvas")
const ctx = canvas.getContext("2d")
const buttons = document.querySelectorAll("button")
const captions = [
  "合成画像　/　2 nm × 2 nm per pixel",
  "4近傍　/　1 領域・561 画素",
  "背景までの距離　/　明るいほど中心に近い",
  "2 領域　/　1,144 nm² ・ 1,100 nm²"
]

function show(stage) {
  const pixels = planes[stage]
  const peak = Math.max(...pixels)
  const frame = ctx.createImageData(canvas.width, canvas.height)
  pixels.forEach((value, i) => {
    const t = value / peak
    let rgb = [27, 34, 50]
    if (stage === 0) rgb = rgb.map(v => v + t * (232 - v))
    if (stage === 2) rgb = [27 + 186*t*t, 34 + 217*t, 50 + 183*Math.sqrt(t)]
    if (stage === 1 || stage === 3) {
      if (value === 1) rgb = [191, 245, 104]
      if (value === 2) rgb = [135, 167, 255]
    }
    frame.data.set([...rgb, 255], 4*i)
  })
  ctx.putImageData(frame, 0, 0)
  buttons.forEach((button, i) => button.setAttribute("aria-pressed", i === stage))
  document.querySelector("figcaption").textContent = captions[stage]
}
buttons.forEach((button, i) => button.addEventListener("click", () => show(i)))
show(3)
