import { useState } from 'react'
import { RotateCw } from 'lucide-react'
import { PlayingCard } from './CardUI'
import { Segments } from './Segments'
import { actions, firstHand, handRanks, positions, raises, startingHands, streets, type Term } from './beginnerCourse'

function Cards({ cards, fadeLastTwo = false }: { cards: string[]; fadeLastTwo?: boolean }) {
  return (
    <span className={'pc-group' + (fadeLastTwo ? ' basic-best' : '')}>
      {cards.map((card, i) => <PlayingCard key={i} card={card} />)}
    </span>
  )
}

function Deal({ count = 5, best = false, reveal = false }) {
  return (
    <div className="basic-deal">
      <div>
        <small>你的底牌</small>
        <Cards cards={firstHand.hero} />
      </div>
      {reveal && (
        <div>
          <small>大盲底牌</small>
          <Cards cards={firstHand.opponent} />
        </div>
      )}
      <div>
        <small>公共牌{count < 5 && ` · ${count} 张`}</small>
        <Cards cards={firstHand.board.map((card, i) => i < count ? card : '')} fadeLastTwo={best} />
      </div>
    </div>
  )
}

function BestFive() {
  const [show, setShow] = useState(false)
  return (
    <>
      <div className="basic-table">
        <Deal best={show} />
        <button className="in-link" aria-pressed={show} onClick={() => setShow(!show)}>
          {show ? '显示全部七张' : '看看哪五张最大'}
        </button>
        {show && <div role="status">两张 A 配上 K、9、6，组成一对 A。2 和 3 用不上。</div>}
      </div>
      <p>从七张牌中选出能组成最强牌型的五张。可以用两张底牌、一张底牌，也可以只用桌上的五张公共牌。</p>
    </>
  )
}

function StreetDemo() {
  const [index, choose] = useState(0)
  const stage = streets[index]
  return (
    <>
      <Segments items={streets.map((s) => s.name)} name="发牌阶段" value={index} onSelect={choose} />
      <div className="basic-table" aria-live="polite">
        <Deal count={stage.count} />
        <div><b lang="en">{stage.english}</b> · {stage.meaning}</div>
      </div>
    </>
  )
}

function SeatDemo() {
  const [after, setAfter] = useState(0)
  const [picked, choose] = useState<number>()
  const first = after ? positions.findIndex((p) => p.short === 'SB') : 0
  const seat = positions[picked ?? first]
  return (
    <>
      <Segments
        items={['翻牌前', '翻牌后']}
        name="行动顺序"
        value={after}
        onSelect={(street) => {
          setAfter(street)
          choose(undefined)
        }}
      />
      <div className="basic-seats" role="group" aria-label="六人桌位置">
        <div className="basic-felt">
          <RotateCw size={20} />
          <b>{positions[first].short} 先行动</b>
        </div>
        {positions.map((p, i) => {
          const order = (i - first + positions.length) % positions.length + 1
          return (
            <button
              key={p.short}
              className={'seat-' + p.short}
              aria-pressed={seat === p}
              aria-label={`${p.short} ${p.name}，第 ${order} 位行动`}
              onClick={() => choose(i)}
            >
              <span>{order}</span>{p.short}
            </button>
          )
        })}
      </div>
      <small>假设六人都能行动，数字是本轮首次行动的顺序。点座位看全称。</small>
      <div className="basic-explain" aria-live="polite">
        <b>{seat.name} · {seat.short}</b> <span lang="en">{seat.english}</span>
        <div>{seat.meaning}</div>
      </div>
    </>
  )
}

function ActionDemo() {
  const [facing, choose] = useState(0)
  const available = facing ? actions.slice(2, 5) : actions.slice(0, 2)
  return (
    <>
      <Segments items={['没人下注', '对手下注 20']} name="翻牌圈局面" value={facing} onSelect={choose} />
      <dl className="basic-lines" aria-live="polite">
        {available.map((term) => (
          <div key={term.name}>
            <dt>{term.name}<small lang="en">{term.english}</small></dt>
            <dd>{term.meaning}</dd>
          </div>
        ))}
      </dl>
      <p>每轮要等大家都行动过，且没人还需补筹码，才能结束。比如翻牌前大家只跟到大盲注，大盲仍可过牌或加注。有人加注，前面的人可能还得再决定一次。</p>
    </>
  )
}

function CardExamples({ ranked }: { ranked: boolean }) {
  const examples: (Term & { cards: string })[] = ranked ? handRanks : startingHands
  return (
    <dl className="basic-lines basic-cards">
      {examples.map((example) => (
        <div key={example.name}>
          <dt>
            {example.short && <b>{example.short} </b>}
            {example.name}
            <small lang="en">{example.english}</small>
          </dt>
          <dd><Cards cards={example.cards.split(' ')} /></dd>
          <dd>{example.meaning}</dd>
        </div>
      ))}
    </dl>
  )
}

function Raises() {
  return (
    <dl className="basic-lines">
      <div><dt>盲注<small>Blinds</small></dt><dd>小盲放 5，大盲放 10。现在底池有 15。</dd></div>
      <div>
        <dt>{raises[0].short}<small>{raises[0].english}</small></dt>
        <dd>枪口位率先加到 25（2.5 BB），叫开池。其他人依次弃牌，轮到大盲。</dd>
      </div>
      <div>
        <dt>{raises[1].short}<small>{raises[1].english}</small></dt>
        <dd>大盲再加到 110（11 BB）。这叫再加注，金额不必是上一次的三倍。</dd>
      </div>
    </dl>
  )
}

function Showdown() {
  return (
    <>
      <div className="basic-table"><Deal reveal /></div>
      <dl className="basic-lines">
        <div>
          <dt>翻牌前<small>底池 225</small></dt>
          <dd>UTG 加到 25，BB 再加到 110，你跟注。两人各投入 110，再加上小盲弃牌前的 5。</dd>
        </div>
        <div>
          <dt>翻牌<small>底池 375</small></dt>
          <dd>BB 先下注 75，你跟注 75。翻前最后加注的人在翻牌又率先下注，叫持续下注（C-bet）。</dd>
        </div>
        <div>
          <dt>转牌、河牌<small>底池 375</small></dt>
          <dd>两轮都是 BB 过牌，你也过牌。没人再加筹码，接下来摊牌。</dd>
        </div>
      </dl>
    </>
  )
}

export function BeginnerExample({ id }: { id: string }) {
  switch (id) {
    case 'goal': return <BestFive />
    case 'streets': return <StreetDemo />
    case 'ranks': return <CardExamples ranked />
    case 'seats': return <SeatDemo />
    case 'actions': return <ActionDemo />
    case 'hands': return <CardExamples ranked={false} />
    case 'raises': return <Raises />
    case 'showdown': return <Showdown />
  }
}
