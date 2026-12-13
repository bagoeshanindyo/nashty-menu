// Slow diagonal "Nashty Hot Chicken" text behind the menu. Only shown on screens wider than a phone (see base.css).
const ROWS = Array.from({ length: 24 }, (_, i) => i)
const WORDS = Array.from({ length: 10 }, (_, i) => i)

export default function RunBg() {
  return (
    <div className="g-bg" aria-hidden="true">
      <div className="g-run">
        {ROWS.map((r) => (
          <div key={r} className={r % 2 ? 'g-row line rev' : 'g-row fill'}>
            {WORDS.map((w) => (
              <span key={w}>Nashty Hot Chicken</span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
