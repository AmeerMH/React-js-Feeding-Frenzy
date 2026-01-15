import { useEffect, useMemo, useRef, useState } from "react"
import { BG_FILES, FISH_FILES } from "./manifest"
import {
    clamp,
    dist2,
    rand,
    pickWeighted,
    loadImageSafe,
    cropRightMagenta,
    drawFrame,
    loadFishType,
} from "./utils"
import { loadFishSheetAuto } from "../engine/spriteSheetAuto"
import { makeAnimState, playClip, stepAnim } from "../engine/animator"

const WORLD_W = 1270
const WORLD_H = 720



const LEVELS = [
    { fishCount: 10, speedMul: 1.0, bgIndex: 0 },
    { fishCount: 13, speedMul: 1.15, bgIndex: 2 },
    { fishCount: 16, speedMul: 1.3, bgIndex: 4 },
]


const GROW_THRESHOLDS = [6, 14] 

const RANK_MAP = [
    { file: "PC _ Computer - Feeding Frenzy - Characters - Minnow.png", scale: 1.0, visual: 1.0, score: 10, speed: [90, 140] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - Angelfish.png", scale: 1.25, visual: 0.5, score: 20, speed: [100, 160] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - John Dory.png", scale: 1.4, visual: 0.6, speed: [110, 170] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - Parrotfish.png", scale: 1.55, visual: 0.70, score: 45, speed: [120, 180] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - Tuna.png", scale: 1.8, visual: 0.78, score: 60, speed: [140, 210] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - Barracuda.png", scale: 2.1, visual: 0.82, score: 80, speed: [160, 240] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - Pufferfish.png", scale: 2.3, visual: 0.55, score: 90, speed: [110, 150] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - Shark.png", scale: 2.8, visual: 0.75, score: 120, speed: [170, 260] },
    { file: "PC _ Computer - Feeding Frenzy - Characters - Orca (Feeding Frenzy).png", scale: 3.4, visual: 0.85, score: 200, speed: [150, 220] },
]



export default function Game() {
    const canvasRef = useRef(null)
    const rafRef = useRef(0)
    const assetsRef = useRef(null)
    const lockedRef = useRef(false)


    const stateRef = useRef({
        running: true,
        levelIndex: 0,
        score: 0,
        eatenThisStage: 0,
        playerStage: 0,
        time: 0,
    })

    const inputRef = useRef({ pointerX: WORLD_W * 0.4, pointerY: WORLD_H * 0.55 })

    const playerRef = useRef({
        x: WORLD_W * 0.4,
        y: WORLD_H * 0.55,
        vx: 0,
        vy: 0,
        dir: 1,
        animT: 0,
        anim: makeAnimState(),
    })


    const fishRef = useRef([])

    const [hud, setHud] = useState({ score: 0, level: 1, stage: 1, progress: 0, gameOver: false })
    const dpr = useMemo(() => window.devicePixelRatio || 1, [])

    useEffect(() => {
        let mounted = true

        async function boot() {
            
            const bgImgs = []
            for (const bg of BG_FILES) {
                const img = await loadImageSafe(`/backgrounds/${bg}`)
                bgImgs.push(cropRightMagenta(img)) 
            }

            
            const fishTypes = {}
            for (const f of FISH_FILES) {
                fishTypes[f] = await loadFishSheetAuto(encodeURI(`/fishs/${f}`), {
                    minFramePixels: 80,         
                    bandRowThreshold: 0.0008,   
                    bandColThreshold: 0.006,    
                    padding: 2,
                })
            }
            assetsRef.current = { bgImgs, fishTypes }


            if (!mounted) return
            resetLevel(0)
            startLoop()
        }

        boot()

        return () => {
            mounted = false
            cancelAnimationFrame(rafRef.current)
        }
        
    }, [])

    function resetLevel(levelIndex) {
        const s = stateRef.current
        s.levelIndex = levelIndex
        s.playerStage = 0
        s.eatenThisStage = 0
        s.running = true

        playerRef.current.x = WORLD_W * 0.4
        playerRef.current.y = WORLD_H * 0.55
        playerRef.current.vx = 0
        playerRef.current.vy = 0
        playerRef.current.dir = 1
        playerRef.current.animT = 0

        fishRef.current = []
        ensureFishCount()
    }

    function ensureFishCount() {
        const s = stateRef.current
        const lvl = LEVELS[s.levelIndex]
        while (fishRef.current.length < lvl.fishCount) fishRef.current.push(spawnFish())
    }

    function spawnFish() {
        const s = stateRef.current
        const lvl = LEVELS[s.levelIndex]

        
        const allowedRanks = s.levelIndex === 0 ? [0, 1, 2] : s.levelIndex === 1 ? [0, 1, 2, 3] : [1, 2, 3, 4]

        const rank = pickWeighted(
            allowedRanks.map((r) => ({ value: r, weight: r === 0 ? 4 : r === 1 ? 3 : r === 2 ? 2 : 1 }))
        )

        const conf = RANK_MAP[rank]
        const side = Math.random() < 0.5 ? "L" : "R"
        const dir = side === "L" ? 1 : -1

        const speed = rand(conf.speed[0], conf.speed[1]) * lvl.speedMul
        const sheet = assetsRef.current.fishTypes[conf.file]

        
        const NATURAL_W = sheet.frameW
        const NATURAL_H = sheet.frameH

        const baseW = NATURAL_W * conf.scale * conf.visual
        const baseH = NATURAL_H * conf.scale * conf.visual






        const x = side === "L" ? -baseW - rand(20, 180) : WORLD_W + baseW + rand(20, 180)
        const y = rand(80, WORLD_H - 80)

        return {
            x,
            y,
            vx: dir * speed,
            vy: rand(-15, 15),
            dir,
            rank,
            w: baseW,
            h: baseH,
            animT: Math.random() * 10,
            dead: false,
            anim: makeAnimState(),

        }
    }

    function playerCanEatRank(rank) {
        
        return rank <= stateRef.current.playerStage
    }

    function playerRadius() {
        const s = stateRef.current
        const PLAYER_SCALES = [1.0, 1.35, 1.7, 2.1, 2.7]
        const scale = PLAYER_SCALES[s.playerStage]
        return 42 * scale
    }

    function startLoop() {
        const canvas = canvasRef.current
        if (!canvas) return
        const ctx = canvas.getContext("2d")

        let last = performance.now()
        let hudAcc = 0

        const loop = (now) => {
            rafRef.current = requestAnimationFrame(loop)
            const dt = Math.min(0.033, (now - last) / 1000)
            last = now

            tick(dt)
            render(ctx, dt)

            hudAcc += dt
            if (hudAcc > 0.12) {
                hudAcc = 0
                const s = stateRef.current
                const need = s.playerStage < 2 ? GROW_THRESHOLDS[s.playerStage] : 10
                setHud({
                    score: s.score,
                    level: s.levelIndex + 1,
                    stage: s.playerStage + 1,
                    progress: clamp(s.eatenThisStage / need, 0, 1),
                    gameOver: !s.running,
                })
            }
        }

        rafRef.current = requestAnimationFrame(loop)
    }

    function tick(dt) {
        const assets = assetsRef.current
        if (!assets) return

        const s = stateRef.current
        if (!s.running) return

        s.time += dt
        ensureFishCount()

        
        const p = playerRef.current
        const inpt = inputRef.current

        const ax = (inpt.pointerX - p.x) * 6.0
        const ay = (inpt.pointerY - p.y) * 6.0
        p.vx += ax * dt
        p.vy += ay * dt

        p.vx *= Math.pow(0.0001, dt)
        p.vy *= Math.pow(0.0001, dt)

        const max = 520
        p.vx = clamp(p.vx, -max, max)
        p.vy = clamp(p.vy, -max, max)

        p.x = clamp(p.x + p.vx * dt, 40, WORLD_W - 40)
        p.y = clamp(p.y + p.vy * dt, 60, WORLD_H - 60)

        p.dir = inpt.pointerX - p.x >= 0 ? 1 : -1
        p.animT += dt

        
        for (const f of fishRef.current) {
            
            const newDir = f.vx >= 0 ? 1 : -1
            if (newDir !== f.dir && (assets.fishTypes[RANK_MAP[f.rank].file]?.clips?.turn?.length)) {
                
                playClip(f.anim, "turn", { fps: 14, loop: false, next: "swim", turningTo: newDir })
            }
            f.x += f.vx * dt
            f.y += f.vy * dt
            f.y += f.vy * dt
            f.animT += dt
            
            const sheet = assets.fishTypes[RANK_MAP[f.rank].file]
            if (sheet && f.anim.clip === "turn") {
                const r = stepAnim(f.anim, sheet.clips, 0) 
                if (r.done) {
                    f.dir = f.anim.turningTo
                    playClip(f.anim, "swim", { loop: true })
                }
            } else {
                f.dir = newDir
            }

            if (f.y < 60) { f.y = 60; f.vy *= -1 }
            if (f.y > WORLD_H - 60) { f.y = WORLD_H - 60; f.vy *= -1 }

            if (f.x < -450 || f.x > WORLD_W + 450) f.dead = true
        }

        
        for (let i = 0; i < fishRef.current.length; i++) {
            const a = fishRef.current[i]
            if (a.dead) continue

            for (let j = i + 1; j < fishRef.current.length; j++) {
                const b = fishRef.current[j]
                if (b.dead) continue

                
                if (a.rank === b.rank) continue

                
                const big = a.rank > b.rank ? a : b
                const small = a.rank > b.rank ? b : a

                const ar = Math.max(big.w, big.h) * 0.22
                const br = Math.max(small.w, small.h) * 0.22

                if (dist2(big.x, big.y, small.x, small.y) < (ar + br) * (ar + br)) {
                    
                    small.dead = true

                    
                    const bigFile = RANK_MAP[big.rank].file
                    const sheet = assets.fishTypes[bigFile]
                    if (sheet?.clips?.eat?.length) {
                        playClip(big.anim, "eat", { fps: 16, loop: false, next: "swim", turningTo: big.dir })
                    }
                }
            }
        }



        
        const pr = playerRadius()
        for (const f of fishRef.current) {
            if (f.dead) continue
            const fr = Math.max(f.w, f.h) * 0.25

            if (dist2(p.x, p.y, f.x, f.y) < (pr + fr) * (pr + fr)) {
                if (playerCanEatRank(f.rank)) {
                    
                    const playerFile = "PC _ Computer - Feeding Frenzy - Characters - Minnow.png"
                    const psheet = assets.fishTypes[playerFile]
                    if (psheet?.clips?.eat?.length) {
                        playClip(playerRef.current.anim, "eat", { fps: 16, loop: false, next: "swim", turningTo: playerRef.current.dir })
                    }

                    f.dead = true

                    s.score += RANK_MAP[f.rank].score
                    s.eatenThisStage += 1

                    if (s.playerStage < 2) {
                        const need = GROW_THRESHOLDS[s.playerStage]
                        if (s.eatenThisStage >= need) {
                            s.playerStage += 1
                            s.eatenThisStage = 0
                        }
                    } else {
                        
                        if (s.eatenThisStage >= 10) {
                            if (s.levelIndex < 2) {
                                resetLevel(s.levelIndex + 1)
                            } else {
                                s.running = false 
                            }
                        }
                    }
                } else {
                    s.running = false
                }
            }
        }

        fishRef.current = fishRef.current.filter((f) => !f.dead)
        ensureFishCount()
    }

    function render(ctx, dt) {
        const assets = assetsRef.current
        if (!assets) return

        const canvas = canvasRef.current
        if (!canvas) return

        const parent = canvas.parentElement
        const cw = parent.clientWidth
        const ch = parent.clientHeight
        const pxW = Math.floor(cw * dpr)
        const pxH = Math.floor(ch * dpr)

        if (canvas.width !== pxW || canvas.height !== pxH) {
            canvas.width = pxW
            canvas.height = pxH
        }

        const scale = Math.min(canvas.width / WORLD_W, canvas.height / WORLD_H)
        const offX = Math.floor((canvas.width - WORLD_W * scale) / 2)
        const offY = Math.floor((canvas.height - WORLD_H * scale) / 2)

        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = "#000"
        ctx.fillRect(0, 0, canvas.width, canvas.height)

        ctx.setTransform(scale, 0, 0, scale, offX, offY)

        
        const bg = assets.bgImgs[LEVELS[stateRef.current.levelIndex].bgIndex] ?? assets.bgImgs[0]
        ctx.drawImage(bg, 0, 0, WORLD_W, WORLD_H)

        
        const enemies = fishRef.current.slice().sort((a, b) => a.y - b.y)
        for (const f of enemies) drawFish(ctx, assets, f, dt)
        drawPlayer(ctx, assets, dt)
    }

    function drawFish(ctx, assets, f, dt) {
        const fishFile = RANK_MAP[f.rank].file
        const sheet = assets.fishTypes[fishFile]
        if (!sheet) return

        
        if (f.anim.clip !== "turn" && f.anim.clip !== "eat") {
            if (f.anim.clip !== "swim") playClip(f.anim, "swim", { loop: true })
        }

        const { frame, done } = stepAnim(f.anim, sheet.clips, dt)
        if (!frame) return

        
        if (f.anim.clip === "eat" && done) playClip(f.anim, "swim", { loop: true })

        
        const flip = (f.anim.clip === "turn")
            ? (f.anim.turningTo === 1)
            : (f.dir === 1)

        const w = f.w
        const h = f.h

        ctx.save()
        ctx.translate(f.x, f.y)
        if (flip) ctx.scale(-1, 1)

        const src = sheet.canvas 
        ctx.drawImage(src, frame.sx, frame.sy, frame.sw, frame.sh, -w / 2, -h / 2, w, h)
        ctx.restore()
    }

    function drawPlayer(ctx, assets, dt) {
        const p = playerRef.current
        const s = stateRef.current

        const playerFile = "PC _ Computer - Feeding Frenzy - Characters - Orca (Feeding Frenzy).png"
        const sheet = assets.fishTypes[playerFile]
        if (!sheet) return

        
        const { frame, done } = stepAnim(p.anim, sheet.clips, dt)
        if (p.anim.clip === "eat" && done) playClip(p.anim, "swim", { loop: true })

        
        if (p.anim.clip !== "eat" && p.anim.clip !== "turn") {
            if (p.anim.clip !== "swim") playClip(p.anim, "swim", { loop: true })
        }

        const scale = [0.8, 1.05, 1.35][s.playerStage]
        const PLAYER_SIZE_MUL = 0.55
        const w = 260 * scale * PLAYER_SIZE_MUL
        const h = 200 * scale * PLAYER_SIZE_MUL


        const flip = p.dir === 1

        ctx.save()
        ctx.translate(p.x, p.y)
        if (flip) ctx.scale(-1, 1)

        const src = sheet.canvas
        const f = frame ?? sheet.clips.swim?.[0]
        if (f) ctx.drawImage(src, f.sx, f.sy, f.sw, f.sh, -w / 2, -h / 2, w, h)
        ctx.restore()
    }


    function onPointerMove(e) {
        const canvas = canvasRef.current
        if (!canvas) return

        const isLocked = document.pointerLockElement === canvas
        lockedRef.current = isLocked

        if (isLocked) {
            
            const dx = e.movementX || 0
            const dy = e.movementY || 0
            inputRef.current.pointerX = clamp(inputRef.current.pointerX + dx * 2.2, 0, WORLD_W)
            inputRef.current.pointerY = clamp(inputRef.current.pointerY + dy * 2.2, 0, WORLD_H)
            return
        }

        
        const rect = canvas.getBoundingClientRect()
        const x = ((e.clientX - rect.left) / rect.width) * WORLD_W
        const y = ((e.clientY - rect.top) / rect.height) * WORLD_H
        inputRef.current.pointerX = clamp(x, 0, WORLD_W)
        inputRef.current.pointerY = clamp(y, 0, WORLD_H)
    }


    function restart() {
        stateRef.current.score = 0
        setHud({ score: 0, level: 1, stage: 1, progress: 0, gameOver: false })
        resetLevel(0)
    }

    return (
        <div
            style={{ width: "100%", height: "100%", position: "relative" }}
            onClick={() => canvasRef.current?.requestPointerLock?.()}
            onMouseMove={onPointerMove}
            onTouchMove={(e) => onPointerMove(e.touches[0])}
        >
            <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />

            {/* HUD */}
            <div style={{
                position: "absolute",
                left: 16,
                top: 12,
                color: "white",
                fontFamily: "system-ui, Arial",
                textShadow: "0 2px 6px rgba(0,0,0,0.6)",
                userSelect: "none",
            }}>
                <div style={{ fontSize: 16, opacity: 0.95 }}>
                    Level: <b>{hud.level}</b> — Stage: <b>{hud.stage}/3</b>
                </div>
                <div style={{ fontSize: 16, marginTop: 4 }}>
                    Score: <b>{hud.score}</b>
                </div>
                <div style={{ marginTop: 8, width: 220, height: 10, background: "rgba(255,255,255,0.15)", borderRadius: 8 }}>
                    <div style={{ width: `${Math.floor(hud.progress * 100)}%`, height: "100%", background: "rgba(120,220,255,0.85)", borderRadius: 8 }} />
                </div>
            </div>

            {/* Game Over */}
            {hud.gameOver && (
                <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(0,0,0,0.55)" }}>
                    <div style={{ width: 360, padding: 18, borderRadius: 14, background: "rgba(10,15,25,0.9)", color: "#fff", textAlign: "center" }}>
                        <div style={{ fontSize: 22, fontWeight: 800 }}>
                            {stateRef.current.running ? "Paused" : "Game Over"}
                        </div>
                        <div style={{ marginTop: 8, opacity: 0.9 }}>Score: <b>{hud.score}</b></div>
                        <button onClick={restart} style={{ marginTop: 14, padding: "10px 14px", borderRadius: 10, border: "0", cursor: "pointer", fontWeight: 700 }}>
                            Restart
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}
