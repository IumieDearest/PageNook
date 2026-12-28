import { useEffect, useState } from 'react'
import { get, set, del, values } from 'idb-keyval' // simple browser database (IndexedDB)
import Reader from './Reader.jsx'

const COLORS = ['#7b4b3a', '#3f5d6e', '#6b7a4f', '#8a5a78', '#b0813c', '#4c4f7a']
// one little decoration set for each of the 3 shelves
const DECOR = [['🪴', '🌿'], ['🐼', '🐼'], ['🕰️', '🌵']]

export default function App() {
  const [books, setBooks] = useState([])
  const [openBook, setOpenBook] = useState(null)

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

  async function removeBook(book) {
    if (!window.confirm(`Remove "${book.title}" from your shelf?`)) return
    await del(book.id)
    setBooks(books.filter((b) => b.id !== book.id))
  }

  // split the books into 3 shelves
  const perShelf = Math.max(6, Math.ceil(books.length / 3))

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

      {DECOR.map(([left, right], shelf) => (
        <section className="shelf" key={shelf}>
          <span className="decor">{left}</span>
          <div className="row">
            {books.slice(shelf * perShelf, (shelf + 1) * perShelf).map((book, i) => (
              <div className="slot" key={book.id}>
                <button
                  className="spine"
                  style={{ background: book.color, height: 150 + (i % 3) * 14 }}
                  onClick={() => setOpenBook(book)}
                  title={book.title}
                >
                  <span>{book.title}</span>
                </button>
                <button className="remove" onClick={() => removeBook(book)} aria-label={`Remove ${book.title}`}>×</button>
              </div>
            ))}
          </div>
          <span className="decor">{right}</span>
        </section>
      ))}

      {openBook && <Reader book={openBook} onSave={updateBook} onClose={() => setOpenBook(null)} />}
    </main>
  )
}
