export function Segments({
  items,
  onSelect,
  value,
  name,
}: {
  items: string[]
  value: number
  onSelect: (v: number) => void
  name: string
}) {
  return (
    <div className="in-seg" role="group" aria-label={name}>
      {items.map((item, i) => (
        <button key={item} aria-pressed={value === i} onClick={() => onSelect(i)}>
          {item}
        </button>
      ))}
    </div>
  )
}
