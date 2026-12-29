import { useEffect, useMemo, useRef, useState } from 'react'
import HTMLFlipBook from 'react-pageflip' // gives the page-turn animation
import * as pdfjs from 'pdfjs-dist'
import 'pdfjs-dist/web/pdf_viewer.css' // styles for the selectable text
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export default function Reader({ book, onSave, onClose }) {
  const [pdf, setPdf] = useState(null)
  const [page, setPage] = useState(0) // 0 means the first page
  const [name, setName] = useState('') // optional bookmark title
  const [error, setError] = useState('')
  const flip = useRef(null)
  const sheets = useRef([]) // the empty paper for each page
  const drawn = useRef(new Set()) // pages that are already drawn
  const marks = useRef([]) // the bookmark tab on each page
  const busy = useRef(false) // true while flipping to a bookmark
  const [ready, setReady] = useState(false) // true once the pages exist

  const press = useRef(0) // time of the last mouse press, to spot a double click
  const clickTimer = useRef(null) // a single click waits a moment before turning

  // on words: drag or Shift + click selects. On blank paper: drag or hold pulls the page.
  function handlePress(e) {
    if (e.button !== 0 || !e.target.closest('.page') || busy.current) return
    clearTimeout(clickTimer.current) // a second click cancels the page turn
    if (e.shiftKey) return // let the browser stretch the selection to here

    const onText = e.target.matches('.textLayer span')
    const hadSelection = window.getSelection().toString() !== ''
    const isDouble = Date.now() - press.current < 350
    press.current = Date.now()
    if (onText && isDouble) return // the browser selects the word

    if (!onText) {
      e.preventDefault() // dragging blank paper should not highlight anything
      window.getSelection().removeAllRanges()
    }

    const book3d = flip.current.pageFlip()
    const box = book3d.getUI().getDistElement().getBoundingClientRect()
    const spot = (ev) => ({ x: ev.clientX - box.left, y: ev.clientY - box.top })
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    let pulling = false
    const pull = () => {
      if (pulling || onText) return // never pull the page from on top of words
      pulling = true
      book3d.startUserTouch(spot(e))
    }
    const holdTimer = setTimeout(pull, 250)
    const move = (ev) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) {
        moved = true
        pull()
      }
      if (pulling) book3d.userMove(spot(ev), false)
    }
    const release = (ev) => {
      clearTimeout(holdTimer)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      if (pulling) return book3d.userStop(spot(ev))
      // you were selecting, or clicking to remove a highlight: stay on this page
      if (moved || hadSelection) return
      clickTimer.current = setTimeout(() => {
        if (spot(ev).x > box.width / 2) book3d.flipNext()
        else book3d.flipPrev()
      }, 300)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
  }

  // open the PDF file
  useEffect(() => {
    book.file.arrayBuffer()
      .then((data) => pdfjs.getDocument({ data }).promise)
      .then(setPdf)
      .catch(() => setError('This PDF could not be opened. It may be damaged or password protected.'))
  }, [])

  // draws only the pages near the one you are reading, so big PDFs stay fast
  async function drawPages(current) {
    for (let i = current - 2; i <= current + 3; i++) {
      if (i < 1 || i > pdf.numPages || drawn.current.has(i)) continue
      drawn.current.add(i)
      const pdfPage = await pdf.getPage(i)
      const viewport = pdfPage.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await pdfPage.render({ canvas, viewport }).promise

      // a box with the same shape as the PDF page, holding the picture and the text
      const size = pdfPage.getViewport({ scale: 1 })
      const holder = document.createElement('div')
      holder.className = 'holder'
      holder.style.width = `min(100cqw, 100cqh * ${size.width / size.height})`
      holder.style.aspectRatio = `${size.width} / ${size.height}`
      const text = document.createElement('div')
      text.className = 'textLayer' // invisible text placed on top of the picture
      holder.append(canvas, text)
      sheets.current[i]?.appendChild(holder)
      // keeps the text lined up when the window is resized
      new ResizeObserver(() => {
        if (holder.clientWidth) holder.style.setProperty('--total-scale-factor', holder.clientWidth / size.width)
      }).observe(holder)
      await new pdfjs.TextLayer({ textContentSource: await pdfPage.getTextContent(), container: text, viewport: size }).render()
    }
  }

  useEffect(() => {
    if (pdf) drawPages(0)
  }, [pdf])

  // useMemo keeps the book from rebuilding every time a bookmark changes
  const pages = useMemo(() => pdf && (
    <HTMLFlipBook
      ref={flip}
      width={420} height={580} size="stretch"
      minWidth={200} maxWidth={1000} minHeight={276} maxHeight={1400}
      usePortrait={true} maxShadowOpacity={0.4}
      useMouseEvents={false} // handlePress above controls the mouse instead
      flippingTime={500} // milliseconds for one page turn (the default was 1000)
      onInit={() => setReady(true)}
      onFlip={(e) => { setPage(e.data); drawPages(e.data) }}
    >
      {Array.from({ length: pdf.numPages + 1 }, (_, i) => (
        <div className="page" key={i}>
          <div className={i % 2 ? 'paper right' : 'paper left'}>
            <div className="print" ref={(el) => { sheets.current[i] = el }} />
            <div className="mark" ref={(el) => { marks.current[i] = el }} />
          </div>
        </div>
      ))}
    </HTMLFlipBook>
  ), [pdf])

  // One sheet of paper has two sides: pages 1-2 are sheet 1, pages 3-4 are sheet 2...
  const sheetOf = (n) => Math.ceil(n / 2)
  const colorOf = (m) => m.color || COLORS[0]

  // write each bookmark on BOTH sides of its sheet, so it turns with the page
  useEffect(() => {
    if (!ready) return
    marks.current.forEach((el, i) => {
      if (!el) return
      const mark = i > 0 && book.bookmarks.find((m) => sheetOf(m.page + 1) === sheetOf(i))
      el.style.display = mark ? 'block' : 'none'
      if (mark) {
        el.textContent = mark.name
        el.style.background = colorOf(mark)
        el.style.top = `${6 + (book.bookmarks.indexOf(mark) % 5) * 18}%`
      }
    })
  }, [ready, book.bookmarks])

  // re-measure the pages whenever the book changes size (also after a live code update)
  useEffect(() => {
    if (!ready) return
    const cover = flip.current.pageFlip().getUI().getDistElement().closest('.cover')
    const watcher = new ResizeObserver(() => flip.current?.pageFlip()?.update())
    watcher.observe(cover)
    return () => watcher.disconnect()
  }, [ready])

  // the page to bookmark: the right-hand page (or the left one at the very end)
  const target = pdf ? Math.min(page % 2 ? page : page + 1, pdf.numPages) : 1
  const current = book.bookmarks.find((m) => sheetOf(m.page + 1) === sheetOf(target))

  function toggleBookmark() {
    const others = book.bookmarks.filter((m) => m !== current)
    const added = { page: target - 1, name: name.trim(), color: COLORS[book.bookmarks.length % COLORS.length] }
    const bookmarks = current ? others : [...others, added].sort((a, b) => a.page - b.page)
    onSave({ ...book, bookmarks })
    setName('')
  }

  // flips quickly, one page at a time, until the bookmarked page is showing
  async function jumpTo(n) {
    if (busy.current) return
    busy.current = true
    const book3d = flip.current.pageFlip()
    const goal = n - (n % 2) // left page of that spread
    const forward = goal > book3d.getCurrentPageIndex()
    let turns = Math.ceil(Math.abs(goal - book3d.getCurrentPageIndex()) / 2)

    // very far away: skip ahead so there are at most 12 animated turns
    if (turns > 12) {
      book3d.turnToPage(goal + (forward ? -24 : 24))
      turns = 12
    }
    drawPages(goal)
    book3d.getSettings().flippingTime = 160 // fast
    for (let t = 0; t < turns; t++) {
      if (forward) book3d.flipNext()
      else book3d.flipPrev()
      await new Promise((done) => setTimeout(done, 200))
    }
    book3d.getSettings().flippingTime = 500 // back to normal
    book3d.turnToPage(n) // makes sure we end on the right page
    setPage(book3d.getCurrentPageIndex())
    drawPages(goal)
    busy.current = false
  }

  // tabs beside the pages for sheets that are not currently showing
  const rail = (side) => (
    <div className={`tabs ${side}`}>
      {book.bookmarks
        .filter((m) => {
          const s = sheetOf(m.page + 1)
          return side === 'before' ? 2 * s < page : 2 * s - 1 > page + 1
        })
        .map((m) => (
          <button className="tab" key={m.page} style={{ background: colorOf(m) }} onClick={() => jumpTo(m.page + 1)} title={`Page ${m.page + 1}`}>
            {m.name}
          </button>
        ))}
    </div>
  )

  return (
    <div className="reader">
      <div className="toolbar">
        <button className="button" onClick={onClose}>Back to shelf</button>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bookmark title (optional)" />
        <button className="button" onClick={toggleBookmark}>{current ? `Remove bookmark (page ${current.page + 1})` : `Bookmark page ${target}`}</button>
      </div>

      {error && <p>{error}</p>}
      {!pdf && !error && <p>Opening your book…</p>}

      {pdf && (
        <>
          <div className="stage">
            <div className="cover" onPointerDown={handlePress}>
              <BookShape />
              {pages}
              {rail('before')}
              {rail('after')}
            </div>
          </div>
          <div className="toolbar">
            <button className="button" onClick={() => flip.current.pageFlip().flipPrev()}>Previous</button>
            <span>Page {Math.max(1, page)} of {pdf.numPages}</span>
            <button className="button" onClick={() => flip.current.pageFlip().flipNext()}>Next</button>
          </div>
        </>
      )}
    </div>
  )
}

const COLORS = ['#a8433a', '#3f6e8c', '#5f7d45', '#b07a2a']

// The cover and the stacked page edges, drawn behind the real pages
function BookShape() {
  // one sheet of the stack. x = distance from the sides, t = top, b = bottom
  const sheet = (x, t, b) => `M${x} ${t + 20} Q${x} ${t} ${x + 22} ${t}
    L455 ${t} Q492 ${t} 500 ${t + 14} Q508 ${t} 545 ${t}
    L${978 - x} ${t} Q${1000 - x} ${t} ${1000 - x} ${t + 20}
    L${1000 - x} ${b - 28} Q${1000 - x} ${b} ${968 - x} ${b}
    L550 ${b} Q512 ${b} 500 ${b + 7} Q488 ${b} 450 ${b}
    L${x + 32} ${b} Q${x} ${b} ${x} ${b - 28} Z`

  return (
    <svg className="book-shape" viewBox="0 0 1000 703" preserveAspectRatio="none" aria-hidden="true">
      {/* dark leather cover */}
      <path fill="#1d110b" d="M1 24 Q1 3 24 2 L976 2 Q999 3 999 24 L999 672 Q999 690 976 690
        L545 690 Q510 690 500 700 Q490 690 455 690 L24 690 Q1 690 1 672 Z" />
      {/* six page edges, each a little smaller than the one below */}
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <path key={n} d={sheet(8 + n * 4, 2 + n, 686 - n * 4)}
          fill={n % 2 ? '#e9b77c' : '#c98a55'} stroke="#8d5530" strokeWidth="1" />
      ))}
      {/* the top sheet: it sits under the real pages and dips at the spine like the rest */}
      <path d={sheet(32, 12, 661)} fill="#f9edcf" />
      {/* string bookmark hanging from the spine */}
      <path d="M500 699 C507 714 492 722 486 736" fill="none" stroke="#b9965a" strokeWidth="4" />
    </svg>
  )
}