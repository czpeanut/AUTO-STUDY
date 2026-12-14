'use client'

// 將目前黑板畫面（包含所有向量圖解、幾何與標註 SVG 層與算式文字）匯出成 PNG 圖檔下載
function serializeSvg(svg: SVGSVGElement, w: number, h: number): string {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(Math.max(1, Math.round(w))))
  clone.setAttribute('height', String(Math.max(1, Math.round(h))))
  if (!clone.getAttribute('viewBox')) {
    clone.setAttribute('viewBox', `0 0 ${Math.max(1, Math.round(w))} ${Math.max(1, Math.round(h))}`)
  }
  const origNodes = svg.querySelectorAll('path, line, rect, circle, polygon, polyline, text, g')
  const cloneNodes = clone.querySelectorAll('path, line, rect, circle, polygon, polyline, text, g')
  origNodes.forEach((orig, i) => {
    const cl = cloneNodes[i] as SVGElement | undefined
    if (!cl) return
    const cs = getComputedStyle(orig)
    cl.style.opacity = cs.opacity
    if (cs.strokeDasharray && cs.strokeDasharray !== 'none') cl.style.strokeDasharray = cs.strokeDasharray
    if (cs.strokeDashoffset) cl.style.strokeDashoffset = cs.strokeDashoffset
    if (cs.clipPath && cs.clipPath !== 'none') cl.style.clipPath = cs.clipPath
    if (cs.transform && cs.transform !== 'none') cl.style.transform = cs.transform
    if (orig.tagName.toLowerCase() === 'text') cl.setAttribute('font-family', '"Noto Sans TC", sans-serif')
  })
  return new XMLSerializer().serializeToString(clone)
}

function loadSvgImage(markup: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}

function cleanTextOf(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement
  clone.querySelectorAll('.katex-mathml, .sr-only').forEach(n => n.remove())
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export async function exportBoardPng(boardEl: HTMLElement, filename = 'board-snapshot.png'): Promise<void> {
  const rb = boardEl.getBoundingClientRect()
  const W = Math.max(320, Math.round(rb.width))
  const H = Math.max(240, Math.round(rb.height))
  const dpr = 2

  const canvas = document.createElement('canvas')
  canvas.width = W * dpr
  canvas.height = H * dpr
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.scale(dpr, dpr)

  // 背景與格線
  const grad = ctx.createRadialGradient(W * 0.3, H * 0.2, 10, W * 0.5, H * 0.5, Math.max(W, H) * 0.9)
  grad.addColorStop(0, '#1d3933')
  grad.addColorStop(0.6, '#142a26')
  grad.addColorStop(1, '#0e201d')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  ctx.strokeStyle = 'rgba(255,255,255,0.06)'
  ctx.lineWidth = 1
  for (let x = 0; x <= W; x += 28) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke()
  }
  for (let y = 0; y <= H; y += 28) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
  }

  ctx.strokeStyle = 'rgba(2,132,199,0.5)'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, W - 2, H - 2)

  // 第一層：一般圖解 SVG（排除最上層標註 SVG）
  const svgs = Array.from(boardEl.querySelectorAll('svg'))
  const overlaySvgs: SVGSVGElement[] = []
  for (const svg of svgs) {
    if (svg.classList.contains('pointer-events-none')) {
      overlaySvgs.push(svg)
      continue
    }
    const r = svg.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) continue
    const img = await loadSvgImage(serializeSvg(svg, r.width, r.height))
    if (img) ctx.drawImage(img, r.left - rb.left, r.top - rb.top, r.width, r.height)
  }

  // 第二層：算式與文字區塊
  const blocks = Array.from(boardEl.querySelectorAll<HTMLElement>('[data-op-id]'))
  for (const el of blocks) {
    if (el instanceof SVGElement) continue
    if (el.querySelector('svg') && !el.innerText.trim()) continue
    // 若是整張圖解卡外框（內含圖解 SVG），不重複當純文字畫
    const hasBigSvg = Array.from(el.querySelectorAll('svg')).some(s => s.getBoundingClientRect().height > 90)
    if (hasBigSvg) continue
    const text = cleanTextOf(el)
    if (!text) continue
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) continue
    const cs = getComputedStyle(el)
    const x = r.left - rb.left
    const y = r.top - rb.top

    if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
      ctx.fillStyle = cs.backgroundColor
      ctx.fillRect(x, y, r.width, r.height)
    }
    if (parseFloat(cs.borderBottomWidth) > 0 && cs.borderBottomColor) {
      ctx.strokeStyle = cs.borderBottomColor
      ctx.lineWidth = parseFloat(cs.borderBottomWidth)
      if (parseFloat(cs.borderTopWidth) > 0) {
        ctx.strokeRect(x, y, r.width, r.height)
      } else {
        ctx.beginPath(); ctx.moveTo(x, y + r.height); ctx.lineTo(x + r.width, y + r.height); ctx.stroke()
      }
    }

    ctx.fillStyle = cs.color || '#f1f5f9'
    const fs = parseFloat(cs.fontSize) || 16
    ctx.font = `${cs.fontWeight || '500'} ${fs}px "Noto Sans TC", sans-serif`
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x + (parseFloat(cs.paddingLeft) || 4), y + r.height / 2, Math.max(40, r.width - 8))
  }

  // 第三層：頂層 SVG 標註（螢光、底線、圈選、交叉劃除）
  for (const svg of overlaySvgs) {
    const r = svg.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) continue
    const img = await loadSvgImage(serializeSvg(svg, r.width, r.height))
    if (img) ctx.drawImage(img, r.left - rb.left, r.top - rb.top, r.width, r.height)
  }

  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'))
  if (!blob) return
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
