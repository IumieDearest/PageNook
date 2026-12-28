import { useEffect, useMemo, useRef, useState } from 'react'
import HTMLFlipBook from 'react-pageflip' // gives the page-turn animation
import * as pdfjs from 'pdfjs-dist'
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
      if (i < 0 || i >= pdf.numPages || drawn.current.has(i)) continue
      drawn.current.add(i)
      const pdfPage = await pdf.getPage(i + 1) // PDF.js counts from 1
      const viewport = pdfPage.getViewport({ scale: 1.6 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await pdfPage.render({ canvas, viewport }).promise
      sheets.current[i]?.appendChild(canvas)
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
      minWidth={280} maxWidth={480} minHeight={390} maxHeight={660}
      usePortrait={true} maxShadowOpacity={0.4}
      onFlip={(e) => { setPage(e.data); drawPages(e.data) }}
    >
      {Array.from({ length: pdf.numPages }, (_, i) => (
        <div className="page" key={i}>
          <div className={i % 2 ? 'paper right' : 'paper left'} ref={(el) => (sheets.current[i] = el)} />
        </div>
      ))}
    </HTMLFlipBook>
  ), [pdf])

  function addBookmark() {
    const others = book.bookmarks.filter((m) => m.page !== page)
    const bookmarks = [...others, { page, name: name.trim() }].sort((a, b) => a.page - b.page)
    onSave({ ...book, bookmarks })
    setName('')
  }

  function jumpTo(target) {
    flip.current.pageFlip().turnToPage(target)
    setPage(target)
    drawPages(target)
  }

  return (
    <div className="reader">
      <div className="toolbar">
        <button className="button" onClick={onClose}>Back to shelf</button>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bookmark title (optional)" />
        <button className="button" onClick={addBookmark}>Add bookmark</button>
      </div>

      {error && <p>{error}</p>}
      {!pdf && !error && <p>Opening your book…</p>}

      {pdf && (
        <>
          <div className="cover">
            {pages}
            <div className="tabs">
              {book.bookmarks.map((mark, i) => (
                <div className="tab" key={mark.page} style={{ background: COLORS[i % COLORS.length] }}>
                  <button onClick={() => jumpTo(mark.page)} aria-label={`Go to page ${mark.page + 1}`}>{mark.name}</button>
                  <button onClick={() => onSave({ ...book, bookmarks: book.bookmarks.filter((m) => m.page !== mark.page) })} aria-label="Remove bookmark">×</button>
                </div>
              ))}
            </div>
          </div>
          <div className="toolbar">
            <button className="button" onClick={() => flip.current.pageFlip().flipPrev()}>Previous</button>
            <span>Page {page + 1} of {pdf.numPages}</span>
            <button className="button" onClick={() => flip.current.pageFlip().flipNext()}>Next</button>
          </div>
        </>
      )}
    </div>
  )
}

const COLORS = ['#a8433a', '#3f6e8c', '#5f7d45', '#b07a2a']
