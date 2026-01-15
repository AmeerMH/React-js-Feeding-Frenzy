export function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v))
}

export function rand(a, b) {
    return a + Math.random() * (b - a)
}

export function dist2(x1, y1, x2, y2) {
    const dx = x2 - x1
    const dy = y2 - y1
    return dx * dx + dy * dy
}

export function pickWeighted(items) {
    let sum = 0
    for (const it of items) sum += it.weight
    let r = Math.random() * sum
    for (const it of items) {
        r -= it.weight
        if (r <= 0) return it.value
    }
    return items[items.length - 1].value
}

export function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = reject
        img.src = src
    })
}

export function chromaKeyToCanvas(img, keys = []) {
    const c = document.createElement("canvas")
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext("2d")
    ctx.drawImage(img, 0, 0)

    if (!keys.length) return c

    const im = ctx.getImageData(0, 0, c.width, c.height)
    const d = im.data

    for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3]
        if (a === 0) continue

        for (const k of keys) {
            const tol = k.tol ?? 0
            if (
                Math.abs(r - k.r) <= tol &&
                Math.abs(g - k.g) <= tol &&
                Math.abs(b - k.b) <= tol
            ) {
                d[i + 3] = 0
                break
            }
        }
    }

    ctx.putImageData(im, 0, 0)
    return c
}

export function cropToCanvas(img, rect) {
    const c = document.createElement("canvas")
    c.width = rect.w
    c.height = rect.h
    const ctx = c.getContext("2d")
    ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h)
    return c
}


export function detectGridLines(img, color = { r: 91, g: 39, b: 185, tol: 35 }) {
    const c = document.createElement("canvas")
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext("2d")
    ctx.drawImage(img, 0, 0)
    const im = ctx.getImageData(0, 0, c.width, c.height)
    const d = im.data

    const w = c.width, h = c.height
    const col = new Uint32Array(w)
    const row = new Uint32Array(h)

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4
            const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3]
            if (a < 60) continue
            if (
                Math.abs(r - color.r) <= color.tol &&
                Math.abs(g - color.g) <= color.tol &&
                Math.abs(b - color.b) <= color.tol
            ) {
                col[x]++
                row[y]++
            }
        }
    }

    const xLinesRaw = []
    const yLinesRaw = []

    const xThresh = Math.floor(h * 0.08)
    const yThresh = Math.floor(w * 0.08)

    for (let x = 0; x < w; x++) if (col[x] > xThresh) xLinesRaw.push(x)
    for (let y = 0; y < h; y++) if (row[y] > yThresh) yLinesRaw.push(y)

    const xLines = clusterLineIndices(xLinesRaw, 3)
    const yLines = clusterLineIndices(yLinesRaw, 6)

    if (xLines[0] !== 0) xLines.unshift(0)
    if (yLines[0] !== 0) yLines.unshift(0)
    if (xLines[xLines.length - 1] !== w - 1) xLines.push(w - 1)
    if (yLines[yLines.length - 1] !== h - 1) yLines.push(h - 1)

    return { xLines, yLines }
}

function clusterLineIndices(arr, gap = 3) {
    if (!arr.length) return []
    const out = []
    let start = arr[0]
    let prev = arr[0]
    for (let i = 1; i < arr.length; i++) {
        const v = arr[i]
        if (v - prev <= gap) {
            prev = v
        } else {
            out.push(Math.round((start + prev) / 2))
            start = v
            prev = v
        }
    }
    out.push(Math.round((start + prev) / 2))
    return out
}


export function buildFramesFromGridLines(xLines, yLines, { pad = 1 } = {}) {
    const frames = []
    for (let r = 0; r < yLines.length - 1; r++) {
        for (let c = 0; c < xLines.length - 1; c++) {
            const x0 = xLines[c] + pad
            const y0 = yLines[r] + pad
            const x1 = xLines[c + 1] - pad
            const y1 = yLines[r + 1] - pad
            const w = Math.max(1, x1 - x0)
            const h = Math.max(1, y1 - y0)
            frames.push({ x: x0, y: y0, w, h })
        }
    }
    return frames
}


export function drawFrame(ctx, sheetCanvas, frame, x, y, w, h, flipX = false) {
    ctx.save()
    ctx.translate(x, y)

    if (flipX) ctx.scale(-1, 1)

    ctx.drawImage(
        sheetCanvas,
        frame.x, frame.y, frame.w, frame.h,
        -w / 2, -h / 2, w, h
    )

    ctx.restore()
}
export function loadImageSafe(url) {
    return loadImage(encodeURI(url))
}

export function cropRightMagenta(img, magenta = { r: 255, g: 0, b: 220, tol: 25 }) {
    const c = document.createElement("canvas")
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext("2d")
    ctx.drawImage(img, 0, 0)
    const im = ctx.getImageData(0, 0, c.width, c.height)
    const d = im.data
    const w = c.width, h = c.height

    const magCol = new Uint32Array(w)
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4
            const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3]
            if (a < 60) continue
            if (
                Math.abs(r - magenta.r) <= magenta.tol &&
                Math.abs(g - magenta.g) <= magenta.tol &&
                Math.abs(b - magenta.b) <= magenta.tol
            ) {
                magCol[x]++
            }
        }
    }

    const thresh = Math.floor(h * 0.6)
    let cutX = w
    for (let x = 0; x < w; x++) {
        if (magCol[x] > thresh) {
            cutX = x
            break
        }
    }

    if (cutX === w) return imgToCanvas(img)

    const out = document.createElement("canvas")
    out.width = cutX
    out.height = h
    out.getContext("2d").drawImage(img, 0, 0, cutX, h, 0, 0, cutX, h)
    return out
}

export function imgToCanvas(img) {
    const c = document.createElement("canvas")
    c.width = img.width
    c.height = img.height
    c.getContext("2d").drawImage(img, 0, 0)
    return c
}

export async function loadFishType(path) {
    const raw = await loadImageSafe(path)

    const clean = chromaKeyToCanvas(raw, [{ r: 91, g: 39, b: 185, tol: 35 }])

    const grid = detectGridLines(raw, { r: 91, g: 39, b: 185, tol: 40 })
    const frames = buildFramesFromGridLines(grid.xLines, grid.yLines, { pad: 1 })

    const cols = Math.max(1, grid.xLines.length - 1)
    const rows = Math.max(1, grid.yLines.length - 1)

    const row = rows > 1 ? 1 : 0
    const count = Math.min(6, cols)
    const swimFrames = Array.from({ length: count }, (_, c) => row * cols + c)

    const f0 = frames[swimFrames[0]] ?? frames[0]
    const baseW = f0?.w ?? 120
    const baseH = f0?.h ?? 90

    return { sheet: clean, frames, cols, rows, swimFrames, baseW, baseH }
}
