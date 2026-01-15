

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const ctx = c.getContext("2d", { willReadFrequently: true })
  return { canvas: c, ctx }
}

function quantKey(r, g, b, q = 16) {
  
  return ((r / q) | 0) + "," + ((g / q) | 0) + "," + ((b / q) | 0)
}

function clusterIndices(indices, gap = 2) {
  if (!indices.length) return []
  indices.sort((a, b) => a - b)
  const out = []
  let s = indices[0]
  let p = indices[0]
  for (let i = 1; i < indices.length; i++) {
    const v = indices[i]
    if (v - p <= gap) {
      p = v
    } else {
      out.push(((s + p) / 2) | 0)
      s = v
      p = v
    }
  }
  out.push(((s + p) / 2) | 0)
  return out
}

function clearLinesAlpha(imageData, xLines, yLines, thickness = 1) {
  const { data, width: w, height: h } = imageData

  const killPixel = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const i = (y * w + x) * 4
    data[i + 3] = 0
  }

  for (const x of xLines) {
    for (let dx = -thickness; dx <= thickness; dx++) {
      const xx = x + dx
      for (let y = 0; y < h; y++) killPixel(xx, y)
    }
  }

  for (const y of yLines) {
    for (let dy = -thickness; dy <= thickness; dy++) {
      const yy = y + dy
      for (let x = 0; x < w; x++) killPixel(x, yy)
    }
  }

  return imageData
}


function detectGridLinesByCommonColor(imageData, axis = "x", {
  alphaMin = 18,
  domRatio = 0.93,
  minDomCount = 24,
  quant = 16,
} = {}) {
  const { data, width: W, height: H } = imageData

  const candidates = [] 

  const scanColumn = (x) => {
    let nonZero = 0
    const hist = new Map()
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4
      const a = data[i + 3]
      if (a < alphaMin) continue
      nonZero++
      const r = data[i], g = data[i + 1], b = data[i + 2]
      const k = quantKey(r, g, b, quant)
      hist.set(k, (hist.get(k) || 0) + 1)
    }
    if (!nonZero) return null
    let bestK = null, bestC = 0
    for (const [k, c] of hist.entries()) {
      if (c > bestC) { bestC = c; bestK = k }
    }
    if (bestC >= minDomCount && bestC / nonZero >= domRatio) {
      return { idx: x, key: bestK }
    }
    return null
  }

  const scanRow = (y) => {
    let nonZero = 0
    const hist = new Map()
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      const a = data[i + 3]
      if (a < alphaMin) continue
      nonZero++
      const r = data[i], g = data[i + 1], b = data[i + 2]
      const k = quantKey(r, g, b, quant)
      hist.set(k, (hist.get(k) || 0) + 1)
    }
    if (!nonZero) return null
    let bestK = null, bestC = 0
    for (const [k, c] of hist.entries()) {
      if (c > bestC) { bestC = c; bestK = k }
    }
    if (bestC >= minDomCount && bestC / nonZero >= domRatio) {
      return { idx: y, key: bestK }
    }
    return null
  }

  if (axis === "x") {
    for (let x = 0; x < W; x++) {
      const r = scanColumn(x)
      if (r) candidates.push(r)
    }
  } else {
    for (let y = 0; y < H; y++) {
      const r = scanRow(y)
      if (r) candidates.push(r)
    }
  }

  if (!candidates.length) return []

  
  const freq = new Map()
  for (const c of candidates) freq.set(c.key, (freq.get(c.key) || 0) + 1)

  let bestKey = null, bestCount = 0
  for (const [k, c] of freq.entries()) {
    if (c > bestCount) { bestCount = c; bestKey = k }
  }

  const lines = candidates.filter((c) => c.key === bestKey).map((c) => c.idx)
  return clusterIndices(lines, 2)
}

function findBands(activeArr, minLen = 4) {
  
  const bands = []
  let s = -1
  for (let i = 0; i < activeArr.length; i++) {
    if (activeArr[i] && s === -1) s = i
    if ((!activeArr[i] || i === activeArr.length - 1) && s !== -1) {
      const e = (activeArr[i] ? i : i - 1)
      if (e - s + 1 >= minLen) bands.push([s, e])
      s = -1
    }
  }
  return bands
}

function countAlphaInRect(data, W, x0, y0, x1, y1, alphaMin = 18) {
  let cnt = 0
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * W + x) * 4
      if (data[i + 3] >= alphaMin) cnt++
    }
  }
  return cnt
}

function bboxAlphaInRect(data, W, x0, y0, x1, y1, alphaMin = 18) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  let pixels = 0
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * W + x) * 4
      if (data[i + 3] < alphaMin) continue
      pixels++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (!pixels) return null
  return { minX, minY, maxX, maxY, pixels }
}


export async function loadFishSheetAuto(src, {
  alphaMin = 18,
  bandRowThreshold = 0.002,   
  bandColThreshold = 0.01,    
  minFramePixels = 400,       
  padding = 2,
} = {}) {
  const img = await loadImage(src)
  const { canvas, ctx } = makeCanvas(img.width, img.height)
  ctx.drawImage(img, 0, 0)

  let imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)

  
  const xLines = detectGridLinesByCommonColor(imageData, "x", { alphaMin })
  const yLines = detectGridLinesByCommonColor(imageData, "y", { alphaMin })

  if (xLines.length || yLines.length) {
    imageData = clearLinesAlpha(imageData, xLines, yLines, 1)
    ctx.putImageData(imageData, 0, 0)
    
    imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  }

  const { data, width: W, height: H } = imageData

  
  const rowActive = new Array(H).fill(false)
  const rowMin = Math.max(10, (W * bandRowThreshold) | 0)

  for (let y = 0; y < H; y++) {
    let cnt = 0
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      if (data[i + 3] >= alphaMin) cnt++
    }
    if (cnt >= rowMin) rowActive[y] = true
  }

  const rowBands = findBands(rowActive, 6) 
  if (!rowBands.length) {
    
    rowBands.push([0, H - 1])
  }

  
  const rows = []

  for (const [y0, y1] of rowBands) {
    const bandH = y1 - y0 + 1
    const colActive = new Array(W).fill(false)
    const colMin = Math.max(6, (bandH * bandColThreshold) | 0)

    for (let x = 0; x < W; x++) {
      let cnt = 0
      for (let y = y0; y <= y1; y++) {
        const i = (y * W + x) * 4
        if (data[i + 3] >= alphaMin) cnt++
      }
      if (cnt >= colMin) colActive[x] = true
    }

    const segs = findBands(colActive, 4) 
    const frames = []

    for (const [x0, x1] of segs) {
      
      const bb = bboxAlphaInRect(data, W, x0, y0, x1, y1, alphaMin)
      if (!bb) continue
      if (bb.pixels < minFramePixels) continue

      const sx = Math.max(0, bb.minX - padding)
      const sy = Math.max(0, bb.minY - padding)
      const ex = Math.min(W - 1, bb.maxX + padding)
      const ey = Math.min(H - 1, bb.maxY + padding)

      frames.push({
        sx,
        sy,
        sw: ex - sx + 1,
        sh: ey - sy + 1,
        pixels: bb.pixels,
      })
    }

    rows.push(frames)
  }

  
  const cleanRows = rows.filter((r) => r && r.length)

  
  const clips = { eat: [], swim: [], turn: [] }

  if (cleanRows.length === 1) {
    clips.swim = cleanRows[0]
  } else if (cleanRows.length === 2) {
    clips.swim = cleanRows[0]
    clips.turn = cleanRows[1]
  } else {
    clips.eat = cleanRows[0]
    clips.turn = cleanRows[cleanRows.length - 1]
    
    for (let i = 1; i < cleanRows.length - 1; i++) {
      clips.swim.push(...cleanRows[i])
    }
  }

  
  if (!clips.eat.length && clips.swim.length) {
    clips.eat = clips.swim.slice(0, Math.min(3, clips.swim.length))
  }

  
  const all = [...clips.swim, ...clips.eat, ...clips.turn].filter(Boolean)
  const maxW = all.reduce((m, f) => Math.max(m, f.sw), 1)
  const maxH = all.reduce((m, f) => Math.max(m, f.sh), 1)

  return {
    image: img,
    canvas, 
    clips,
    frameW: maxW,
    frameH: maxH,
  }
}
