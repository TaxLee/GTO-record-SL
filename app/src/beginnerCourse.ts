// 同一手牌贯穿发牌、选牌和最后的摊牌。牌面编码沿用 CardUI。
export const firstHand = {
  hero: ['As', 'Ks'],
  opponent: ['Ad', 'Qd'],
  board: ['Ah', '9c', '6d', '2s', '3h'],
}

export type Term = {
  name: string
  english: string
  short?: string
  meaning: string
}

export const streets = [
  { name: '翻牌前', english: 'Preflop', count: 0, meaning: '每人拿到两张底牌，桌上还没有公共牌。' },
  { name: '翻牌', english: 'Flop', count: 3, meaning: '一次翻开三张公共牌，所有留下的玩家都能用。' },
  { name: '转牌', english: 'Turn', count: 4, meaning: '加发一张，桌上共有四张公共牌。' },
  { name: '河牌', english: 'River', count: 5, meaning: '发出最后一张公共牌，进入最后一轮下注。' },
]

// 从强到弱。皇家同花顺是最高的同花顺。
export const handRanks = [
  { name: '同花顺', english: 'Straight Flush', meaning: '同一花色的五张连续牌。', cards: '9s 8s 7s 6s 5s' },
  { name: '四条', english: 'Four of a Kind', meaning: '四张同点数的牌。', cards: 'Qh Qs Qc Qd 5c' },
  { name: '葫芦', english: 'Full House', meaning: '三条加一对。', cards: '8h 8s 8c 5d 5c' },
  { name: '同花', english: 'Flush', meaning: '五张同花色，不连续。', cards: 'Ah Jh 8h 5h 2h' },
  { name: '顺子', english: 'Straight', meaning: '五张连续牌，花色不全相同。', cards: 'Ts 9c 8h 7s 6d' },
  { name: '三条', english: 'Three of a Kind', meaning: '三张同点数，另两张点数不同。', cards: '7d 7s 7c Ah 9d' },
  { name: '两对', english: 'Two Pair', meaning: '两组不同点数的对子。', cards: 'Kh Ks 4c 4d 9h' },
  { name: '一对', english: 'One Pair', meaning: '两张同点数，另三张点数各不同。', cards: 'As Ah Ks 9c 6d' },
  { name: '高牌', english: 'High Card', meaning: '以上都没组成，从最大的一张开始比。', cards: 'Ad Qc 9s 7h 2d' },
]

// 与开牌矩阵的六人桌命名一致，按翻前首轮的顺时针顺序排列。
export const positions = [
  { short: 'UTG', name: '枪口位', english: 'Under the Gun', meaning: '坐在大盲左边，翻牌前第一个行动。' },
  { short: 'HJ', name: '劫位', english: 'Hijack', meaning: '在庄位前两席，翻牌前第二个行动。' },
  { short: 'CO', name: '关煞位', english: 'Cutoff', meaning: '在庄位前一席，也叫切位。' },
  { short: 'BTN', name: '庄位', english: 'Button', meaning: '有庄家标记，翻牌后每轮按顺序排在最后。' },
  { short: 'SB', name: '小盲位', english: 'Small Blind', meaning: '庄位左边第一席，发牌前先放小盲注。' },
  { short: 'BB', name: '大盲位', english: 'Big Blind', meaning: '小盲左边一席，先放大盲注。金额里的 1 BB 就是一份大盲注。' },
]

export const actions = [
  { name: '过牌', english: 'Check', meaning: '不加筹码，把行动交给下一位，自己还在这手牌里。' },
  { name: '下注', english: 'Bet', meaning: '本轮第一个主动放入筹码。' },
  { name: '弃牌', english: 'Fold', meaning: '退出这手牌，已投入的筹码留在底池。' },
  { name: '跟注', english: 'Call', meaning: '补齐本轮差额。对手下 20，你本轮还没投，就跟 20。' },
  { name: '加注', english: 'Raise', meaning: '把本轮要跟的总额提高。例如对手下 20，你加到 60。' },
  { name: '全下', english: 'All-in', meaning: '投入自己剩下的全部筹码，仍能争夺自己有份的底池。' },
]

export const startingHands = [
  { short: 'AKs', name: '同花起手牌', english: 'Suited', meaning: '末尾的 s 表示两张花色相同。', cards: 'As Ks' },
  { short: 'AKo', name: '非同花起手牌', english: 'Offsuit', meaning: '末尾的 o 表示两张花色不同。', cards: 'As Kh' },
  { short: 'TT', name: '口袋对子', english: 'Pocket Pair', meaning: '两张点数相同。TT 是一对 10，不加后缀。', cards: 'Ts Td' },
]

export const raises = [
  { short: 'RFI', name: '率先加注入池', english: 'Raise First In', meaning: '翻牌前，前面没人主动跟入或加注，你第一个加注开池。' },
  { short: '3-bet', name: '再加注', english: 'Three-bet', meaning: '翻牌前，第一次加注之后的再加注。数字表示下注层次，金额不一定是三倍。' },
  { short: '4-bet', name: '再次加注', english: 'Four-bet', meaning: '面对 3-bet 再提高总额。' },
  { short: 'C-bet', name: '持续下注', english: 'Continuation Bet', meaning: '例如翻牌前最后加注的人，在翻牌圈又率先下注。' },
]

export const glossary: { group: string; terms: Term[] }[] = [
  { group: '基本规则', terms: [
    { short: 'NLHE', name: '无限注德州扑克', english: 'No-Limit Texas Hold’em', meaning: '在满足下注规则时，最多可投入自己桌上剩下的全部筹码。' },
    { name: '底牌', english: 'Hole Cards', meaning: '每人各自持有的两张暗牌。' },
    { name: '公共牌', english: 'Community Cards / Board', meaning: '桌面上大家共用的牌，最多五张。' },
    { name: '底池', english: 'Pot', meaning: '这手牌里所有人投入、供大家争夺的筹码。' },
    { name: '后手', english: 'Stack', meaning: '玩家面前还没投入的筹码。' },
    { name: '摊牌', english: 'Showdown', meaning: '下注结束后，留下的人亮出底牌比大小。' },
    { name: '踢脚牌', english: 'Kicker', meaning: '例如双方都是一对 A，就依次比较最佳五张里剩下的三张单牌。' },
  ] },
  { group: '四条街', terms: streets },
  { group: '六人桌位置', terms: [
    ...positions,
    { short: 'IP', name: '有位置', english: 'In Position', meaning: '翻牌后相对另一位玩家后行动。' },
    { short: 'OOP', name: '没位置', english: 'Out of Position', meaning: '翻牌后相对另一位玩家先行动。' },
  ] },
  { group: '常用行动', terms: [...actions, ...raises] },
  { group: '单张牌的花色', terms: [
    { short: 's', name: '黑桃 ♠', english: 'Spades', meaning: 'As 代表黑桃 A。注意 AKs 末尾的 s 是指两张同花色。' },
    { short: 'h', name: '红桃 ♥', english: 'Hearts', meaning: 'Ah 代表红桃 A。' },
    { short: 'd', name: '方块 ♦', english: 'Diamonds', meaning: 'Ad 代表方块 A。' },
    { short: 'c', name: '梅花 ♣', english: 'Clubs', meaning: 'Ac 代表梅花 A。' },
  ] },
  { group: '起手牌与牌型', terms: [
    ...startingHands, ...handRanks,
    { name: '皇家同花顺', english: 'Royal Flush', meaning: '同一花色的 A、K、Q、J、T，最大的同花顺。' },
  ] },
  { group: '继续学习', terms: [
    { name: '范围', english: 'Range', meaning: '在某个局面下，一个玩家可能持有的各种底牌。' },
    { name: '权益', english: 'Equity', meaning: '假设剩余的牌都发完且没人再弃牌，平均能分到的底池比例。' },
    { short: 'EV', name: '期望收益', english: 'Expected Value', meaning: '同一种决策在相同条件下重复很多次，平均每次能赢或输多少。' },
    { short: 'GTO', name: '博弈论最优策略', english: 'Game Theory Optimal', meaning: '以给定规则下的均衡为参照的策略。采用这种策略也可能输掉某一手。' },
  ] },
]

const normalize = (text: string) => text.toLowerCase().replace(/[\s'’-]/g, '')
export function findTerms(query: string) {
  const needle = normalize(query)
  if (!needle) return glossary
  // 缩写精确命中时，CO 不应混入 Community Cards 等包含它的长词。
  const exact = (term: Term) => !!term.short && normalize(term.short) === needle
  const match = glossary.some(({ terms }) => terms.some(exact))
    ? exact
    : ({ short, name, english, meaning }: Term) =>
        [short, name, english, meaning].some((field) => field && normalize(field).includes(needle))
  return glossary
    .map(({ group, terms }) => ({ group, terms: terms.filter(match) }))
    .filter(({ terms }) => terms.length)
}

const rules = ['德州扑克规则', 'https://www.pokerstars.com/poker/games/texas-holdem/']
const ranks = ['牌型大小', 'https://www.pokerstars.com/poker/games/rules/hand-rankings/']
const terms = ['扑克词典', 'https://www.pokerstars.com/poker/terms/']
const position = ['位置与顺序', 'https://www.pokerstars.com/poker/learn/lesson/position/']

export const beginnerLessons = [
  {
    id: 'goal',
    title: '一手牌怎么赢？',
    intro: '德州扑克（Texas Hold’em）用一副去掉大小王的 52 张牌。每人拿到两张只有自己能看的底牌，桌上还会陆续翻开最多五张大家共用的公共牌。',
    note: '大家投入的筹码合在一起叫底池（Pot）。如果其他人都放弃这手牌，也就是弃牌，你就直接赢下底池。否则，最后留下的人亮牌比大小，这叫摊牌（Showdown）。',
    quiz: '摊牌时，最少要用几张自己的底牌？',
    options: ['2 张', '1 张', '0 张'],
    answer: 2,
    why: '只比较最好的五张。如果两人的最佳五张都是公共牌，谁也没用底牌，两人平分底池。',
    source: rules,
  },
  {
    id: 'streets',
    title: '公共牌分几次发？',
    intro: '一手牌最多有四轮下注，每轮叫一条街。点下面的街名，看看公共牌怎样从零张变成五张。',
    note: '记住 3、1、1。翻牌一次发三张，转牌和河牌各加一张。每发一次，大家就有一轮行动机会。如果只剩一人没弃牌，这手就提前结束。',
    quiz: '刚发完转牌，桌上共有几张公共牌？',
    options: ['3 张', '4 张', '5 张'],
    answer: 1,
    why: '翻牌的三张加上转牌的一张，共四张。第五张要等到河牌才发。',
    source: rules,
  },
  {
    id: 'ranks',
    title: '九种牌型怎么比？',
    intro: '下面从强到弱排列，靠上的赢。点数从大到小是 A、K、Q、J、T（10）、9 到 2。花色不分大小。',
    note: 'A 可以接在 K 上面，也可以在 A、2、3、4、5 里当最小的牌，不能跨头尾连成 Q、K、A、2、3。同花色的 A、K、Q、J、T 叫皇家同花顺。',
    quiz: '你有同花，对手有顺子，谁赢？',
    options: ['我的同花', '对手的顺子', '平分底池'],
    answer: 0,
    why: '标准德州扑克里，同花大于顺子。先比牌型，牌型相同才需要比点数。',
    source: ranks,
  },
  {
    id: 'seats',
    title: '六人桌谁先行动？',
    intro: '先找庄位 BTN。每手结束，庄家标记顺时针移一席。庄位左边两人要在发牌前先放筹码，叫盲注。比如 5 / 10 的桌子，小盲放 5，大盲放 10。',
    note: '普通六人桌翻牌前从大盲左边开始。翻牌后从庄位左边开始，跳过弃牌或已投完筹码的人。相对对手后行动叫有位置（IP），先行动叫没位置（OOP）。',
    quiz: '翻牌后只剩庄位和大盲，都还有筹码。谁先行动？',
    options: ['庄位 BTN', '大盲 BB'],
    answer: 1,
    why: '从庄位左边找，小盲已弃牌，轮到大盲。庄位可以先看大盲做什么，再做决定。',
    source: position,
  },
  {
    id: 'actions',
    title: '过牌和跟注差在哪？',
    intro: '轮到你时，先看要不要补筹码。假设刚发完翻牌，你和对手都有足够的筹码。切换下面两种情况，看看能做哪些动作。',
    note: '在无限注德州里，全下（All-in）就是把剩余筹码全投进去。即使不够跟满也可以全下，之后不用再行动。别人多投的部分另算，你不能赢走那部分。',
    quiz: '对手刚下注 20，你本轮还没投入。想继续，又不想加注，怎么做？',
    options: ['过牌', '跟注 20', '弃牌'],
    answer: 1,
    why: '面对下注，需要补齐差额才能跟注。过牌只能在无需再补筹码时使用。',
    source: rules,
  },
  {
    id: 'hands',
    title: 'AKs 和 AKo 怎么读？',
    intro: '先读点数，再看末尾。A、K、Q、J、T 分别是 Ace、King、Queen、Jack、Ten。四种花色是 ♠ 黑桃、♥ 红桃、♦ 方块和 ♣ 梅花。',
    note: '留意写法。AKs 代表任意同花色的 A 和 K，而 As Ks 写明了两张都是黑桃。单张牌后的 s、h、d、c 分别代表黑桃、红桃、方块、梅花。',
    quiz: '手里是 J♦ 和 10♣，在起手牌表里该找哪一格？',
    options: ['JTs', 'JTo', 'TT'],
    answer: 1,
    why: '10 写作 T，方块和梅花是不同花色，所以在 JT 后面加 o。',
    source: terms,
  },
  {
    id: 'raises',
    title: '读懂 BB 和 3-bet',
    intro: 'BB 既能指大盲位，也能表示筹码数量。5 / 10 的桌子上，1 BB 等于 10 筹码。翻牌前把大盲注算作第一层，第一次加注是第二层，再加注就是第三层，也叫 3-bet。',
    note: '“加到”说的是本轮总额。大盲已经放了 10，要加到 110，只需再放 100。若枪口位继续加注，就是 4-bet。',
    quiz: '枪口位已经投了 25，现在想跟到 110，还要补多少？',
    options: ['85', '100', '110'],
    answer: 0,
    why: '这轮先前投入的 25 也算在内。110 减 25 等于 85，即 8.5 BB。',
    source: rules,
  },
  {
    id: 'showdown',
    title: '读完你的第一手牌',
    intro: '你在枪口位，拿着第一课的 A♠ K♠。接着上一课，只有你和大盲留到翻牌。这手没有额外费用，看看底池是怎么变化的。',
    note: '双方都是一对 A。对子一样大，就从大到小比最佳五张里的另外三张，叫踢脚牌（Kicker）。只要有一张分出高低就能决定胜负。五张一样大才平分。',
    quiz: '对手亮出 A♦ Q♦，这 375 筹码归谁？',
    options: ['我赢', '大盲赢', '平分底池'],
    answer: 0,
    why: '你的五张是 A、A、K、9、6，对手是 A、A、Q、9、6。第一张踢脚牌 K 大于 Q，你赢下底池。',
    source: ranks,
  },
]

export const beginnerKey = 'pocket:beginner:v1'
export type BeginnerProgress = { current: string; answers: Record<string, number> }

export function readBeginner(raw: string | null): BeginnerProgress {
  const progress: BeginnerProgress = { current: beginnerLessons[0].id, answers: {} }
  try {
    const saved = JSON.parse(raw || 'null')
    for (const lesson of beginnerLessons) {
      if (saved?.current === lesson.id) progress.current = lesson.id
      const choice = saved?.answers?.[lesson.id]
      if (Number.isInteger(choice) && lesson.options[choice]) progress.answers[lesson.id] = choice
    }
  } catch {
    // 损坏的本机记录不应阻止阅读课程。
  }
  return progress
}
