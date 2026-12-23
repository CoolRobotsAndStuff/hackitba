/**
 * @file Ambient logo — the HAL-eye/Aleph canvas in the header.
 * Two states: idle and active (while planning/executing). Purely decorative;
 * exports only setActive().
 */
const canvas = document.getElementById('logo-canvas')
const ctx = canvas.getContext('2d')
const CX = 32, CY = 32

let active = false
let t = 0
const particles = Array.from({ length: 12 }, (_, i) => ({
  angle: (Math.PI * 2 * i) / 12,
  radius: 10 + Math.random() * 8,
  speed: 0.008 + Math.random() * 0.012,
  size: 0.4 + Math.random() * 0.6,
  bright: 0.3 + Math.random() * 0.7
}))

export function setActive(value) { active = value }

function draw() {
  t += 0.016
  const I = active ? 1 : 0.12
  ctx.clearRect(0, 0, 64, 64)

  const ringPulse = 1 + Math.sin(t * 1.5) * 0.02 * (1 + I * 3)
  ctx.beginPath(); ctx.arc(CX, CY, 22 * ringPulse, 0, Math.PI * 2)
  ctx.strokeStyle = `rgba(140,105,60,${0.3 + I * 0.25})`; ctx.lineWidth = 1.5; ctx.stroke()

  const speedFactor = active ? 4 : 1
  particles.forEach(p => {
    p.angle += p.speed * speedFactor
    const r = p.radius + Math.sin(t * 2 + p.angle * 3) * 2 * I
    ctx.beginPath()
    ctx.arc(CX + Math.cos(p.angle) * r, CY + Math.sin(p.angle) * r, p.size * (1 + I * 0.8), 0, Math.PI * 2)
    ctx.fillStyle = `rgba(212,192,160,${p.bright * (0.15 + I * 0.6)})`; ctx.fill()
  })

  // Core shifts red (idle) -> warm white (active).
  const cR = 200 + 55 * I, cG = 60 + 126 * I, cB = 30 + 85 * I
  const coreR = 2.5 + Math.sin(t * 3) * 0.8 * (1 + I * 2)
  const grad = ctx.createRadialGradient(CX, CY, 0, CX, CY, coreR)
  grad.addColorStop(0, `rgba(${cR},${cG},${cB},1)`)
  grad.addColorStop(1, `rgba(${cR * 0.5},${cG * 0.3},${cB * 0.2},0)`)
  ctx.beginPath(); ctx.arc(CX, CY, coreR, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill()

  requestAnimationFrame(draw)
}
draw()
