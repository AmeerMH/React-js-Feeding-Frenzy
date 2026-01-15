

export function makeAnimState() {
  return {
    clip: "swim",
    t: 0,
    fps: 12,
    loop: true,
    next: "swim",
    turningTo: 1, 
  }
}

export function playClip(anim, clip, {
  fps = anim.fps,
  loop = true,
  next = "swim",
  turningTo = anim.turningTo,
} = {}) {
  anim.clip = clip
  anim.t = 0
  anim.fps = fps
  anim.loop = loop
  anim.next = next
  anim.turningTo = turningTo
}

export function stepAnim(anim, clips, dt) {
  const frames = clips[anim.clip] || []
  if (!frames.length) return { frame: null, done: true }

  anim.t += dt
  const idx = Math.floor(anim.t * anim.fps)

  if (anim.loop) {
    const i = idx % frames.length
    return { frame: frames[i], done: false }
  } else {
    if (idx >= frames.length) {
      return { frame: frames[frames.length - 1], done: true }
    }
    return { frame: frames[idx], done: false }
  }
}
