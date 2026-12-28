import { useEffect, useState } from 'react'
import { get, set, del, values } from 'idb-keyval' // simple browser database (IndexedDB)
import Reader from './Reader.jsx'

const COLORS = ['#7b4b3a', '#3f5d6e', '#6b7a4f', '#8a5a78', '#b0813c', '#4c4f7a']
// one little decoration set for each of the 3 shelves
const DECOR = [['🪴', '🌿'], ['🐼', '🐼'], ['🕰️', '🌵']]

export default function App() {
  const [books, setBooks] = useState([])
  const [openBook, setOpenBook] = useState(null)
  const [selecting, setSelecting] = useState(false) // true after clicking the trash bin
  const [selected, setSelected] = useState([]) // ids of the books picked for the trash

  // load the saved books once, when the page opens
  useEffect(() => {
    values().then((saved) => setBooks(saved.sort((a, b) => a.id - b.id)))
  }, [])

  async function handleUpload(event) {
    const file = event.target.files[0]
    if (!file) return
    const book = {
      id: Date.now(),
      title: file.name.replace(/\.pdf$/i, ''),
      color: COLORS[books.length % COLORS.length],
      file,
      bookmarks: [],
    }
    await set(book.id, book)
    setBooks([...books, book])
    event.target.value = '' // lets you pick the same file again
  }

  // saves changes such as new bookmarks
  async function updateBook(changed) {
    await set(changed.id, changed)
    setOpenBook(changed)
    setBooks((old) => old.map((b) => (b.id === changed.id ? changed : b)))
  }

  // asks first, then deletes one or many books for good
  async function throwAway(ids) {
    if (ids.length === 0) return
    if (!window.confirm(`Permanently throw away ${ids.length} book(s)? This cannot be undone.`)) return
    for (const id of ids) await del(id)
    setBooks((old) => old.filter((b) => !ids.includes(b.id)))
    setSelected([])
    setSelecting(false)
  }

  function clickBook(book) {
    if (!selecting) return setOpenBook(book)
    // pick or unpick the book
    setSelected(selected.includes(book.id) ? selected.filter((id) => id !== book.id) : [...selected, book.id])
  }

  // titles longer than this don't fit standing up, so those books lie down
  const LONG = 22

  // each item on a shelf is one standing book OR a stack of up to 3 lying books
  const items = []
  let stack = null
  books.forEach((book) => {
    if (book.title.length <= LONG) return items.push([book])
    if (!stack || stack.length === 3) {
      stack = []
      items.push(stack)
    }
    stack.push(book)
  })
  const perShelf = Math.max(5, Math.ceil(items.length / 3)) // split into 3 shelves

  return (
    <main>
      <header>
        <h1>PageNook</h1>
        <label className="button">
          Add a PDF
          <input type="file" accept="application/pdf" onChange={handleUpload} />
        </label>
      </header>

      {books.length === 0 && <p className="hint">Your shelves are empty. Add a PDF to get your first book.</p>}

      <div className="case">
        <div className="shelves">
          {DECOR.map(([left, right], shelf) => (
            <section className="shelf" key={shelf}>
              <span className="decor">{left}</span>
              <div className="row">
                {items.slice(shelf * perShelf, (shelf + 1) * perShelf).map((item, i) => {
                  const lying = item[0].title.length > LONG
                  return (
                    <div className={lying ? 'slot stack' : 'slot'} key={item[0].id}>
                      {item.map((book) => (
                        <button
                          key={book.id}
                          className={`spine ${lying ? 'lying' : ''} ${selected.includes(book.id) ? 'picked' : ''}`}
                          style={{ background: book.color, height: lying ? undefined : `${76 + (i % 3) * 8}%` }}
                          onClick={() => clickBook(book)}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData('book', book.id)}
                          title={book.title}
                        >
                          <span>{book.title}</span>
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
              <span className="decor">{right}</span>
            </section>
          ))}
        </div>

        {/* the trash bin stands beside the shelves */}
        <button
          className={selecting ? 'trash active' : 'trash'}
          title="Click to pick books, or drag a book here"
          onClick={() => { setSelecting(!selecting); setSelected([]) }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const id = Number(e.dataTransfer.getData('book')); if (id) throwAway([id]) }}
        >
          {/* hand-drawn style recycle bin, made with SVG shapes */}
          <svg viewBox="0 0 100 120" aria-hidden="true" stroke="#7a3b2c" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
            {/* body */}
            <path d="M16 46 L84 45 L76 112 Q50 116 25 111 Z" fill="#eaf8df" />
            {/* lid */}
            <path d="M11 37 Q18 10 50 9 Q83 10 89 36 L89 46 Q50 50 11 47 Z" fill="#9ca682" />
            {/* opening in the lid */}
            <path d="M30 22 Q50 19 70 22 L73 33 Q50 36 27 33 Z" fill="#f4fbea" />
            {/* recycle arrows */}
            <g fill="none" stroke="#b98f88" strokeWidth="4">
              <path d="M40 70 Q50 59 61 69 M62 61 L62 70 L53 70" />
              <path d="M66 79 Q66 93 52 95 M58 89 L51 95 L58 101" />
              <path d="M40 93 Q30 85 36 75 M29 79 L36 74 L39 83" />
            </g>
          </svg>
          Trash
        </button>
      </div>

      <footer>
        {selecting && (
          <>
            <span>Click the books you want to throw away.</span>
            <button className="button" disabled={!selected.length} onClick={() => throwAway(selected)}>Throw away ({selected.length})</button>
            <button className="button" onClick={() => { setSelecting(false); setSelected([]) }}>Cancel</button>
          </>
        )}
      </footer>

      {openBook && <Reader book={openBook} onSave={updateBook} onClose={() => setOpenBook(null)} />}
    </main>
  )
}