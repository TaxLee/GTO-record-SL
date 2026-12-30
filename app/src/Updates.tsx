import { ChevronDown } from 'lucide-react'
import { version } from '../package.json'
import './updates.css'

// Newest first. Keep these notes in the app bundle so they work offline too.
const releases = [
  {
    number: version,
    title: '从入门到深筹码训练',
    changes: [
      '零基础入门含 8 节互动课和 50 个术语，可以离线续学。',
      '200 BB 新增 120 道计分题。全库有 866 道计分题和 200 道观察题，支持按个人进度复习。',
      '多窗口保存会检查冲突。历史记录可批量删除，5 秒内可撤销。',
      '保留原有主题和偏好，新增可选的「爆金币」。关闭本站所有旧窗口后重新打开，即可使用缓存好的新版本。',
    ],
  },
  {
    number: '1.8.0-beta.2',
    title: '按个人进度复习',
    changes: [
      'EV 训练可按最近的错题、薄弱街次和复习间隔推荐练习，每轮最多 6 题。',
      '长期保留每道计分题最近一次选择。超过 500 条明细后，已练进度和待重练题仍可找回。',
      '进入训练时再加载题库。首次缓存完成后，断网也可以继续练习。',
    ],
  },
  {
    number: '1.8.0-beta.1',
    title: '200 BB 深筹码训练',
    changes: [
      '200 BB 新增 48 道翻牌题和 72 道转牌题。每道题都核对了两套算法各三期的行动收益。',
      '原有 64 道条件题保留。旧主树的 8 道观察题继续单列，过往成绩不变。',
    ],
  },
  {
    number: '1.8.0-alpha.3',
    title: '零基础入门',
    changes: [
      '学习中心新增 8 节短课，从拿到第一手牌到摊牌比大小。可逐街翻牌、点选座位、补练错题。',
      '术语速查收录 50 个词条，支持中文、英文和缩写搜索。课程与词典均可离线使用。',
      '入门进度单独保存。原 16 课的第一组改名为「策略基础」，原有答案和 EV 成绩保留。',
    ],
  },
  {
    number: '1.8.0-alpha.2',
    title: '本地开发版',
    changes: [
      '历史记录支持勾选和全选。全选只针对当前筛选结果，删除后可在 5 秒内整批撤销。',
      '新增「爆金币」皮肤。打开「数据与设置」即可切换，首次使用仍为晴空蓝。',
      '更新日志可离线查看，点开版本即可回顾改动。',
      '多个窗口同时记账或练习时，会检查是否已有新进度，遇到冲突会提示保留当前内容。',
      '完成 200 BB 主树的全局复核。逐题验证仍待完成，主树题目继续只供观察。',
    ],
  },
  {
    number: '1.7.1',
    title: '主题与导航',
    changes: [
      '五个常用入口移至顶部。手机上的快速记账可以收起，未保存的草稿会在下次进入时展开。',
      '提供晴空蓝、松石绿、暖沙金和深夜蓝四套主题，支持跟随系统。首页可隐藏金额和盈亏曲线。',
    ],
  },
  {
    number: '1.7',
    title: '深筹码三街训练',
    changes: ['新增 100 BB 和 200 BB 对照练习。可以比较不同筹码深度下的下注、过牌加注和河牌权益。'],
  },
  {
    number: '1.6',
    title: '完整范围三街训练',
    changes: ['新增 40 BB 完整范围练习，可以对照两套模型的行动频率和预期收益。'],
  },
  {
    number: '1.5',
    title: '翻前位置与范围',
    changes: ['支持按位置和筹码深度查看六人桌翻前范围。EV 练习可按位置、决策类型和街次筛选。'],
  },
  {
    number: '1.4',
    title: 'EV 实战训练',
    changes: ['按行动的预期收益损失评分。每轮最多 6 题，可暂停、继续和重做错题，观察题不计分。'],
  },
  {
    number: '1.3',
    title: '统计与复习',
    changes: ['个人统计支持按大盲换算。回放时可隐藏后续信息、重做决策并标记难点，私人教练会安排复习。'],
  },
  {
    number: '1.2',
    title: '手牌复盘与权益',
    changes: ['新增独立复盘、逐步回放和摊牌权益计算。账本备份开始包含手牌和已记录的行动。'],
  },
  {
    number: '1.1',
    title: '筹码与盲注',
    changes: ['支持自定义筹码兑换比例和每局盲注。新增基础课程、起手牌矩阵及河牌实验。'],
  },
]

export function Updates() {
  return (
    <section className="card releases" aria-label="按版本查看更新">
      {releases.map(({ number, title, changes }, i) => (
        <details key={number} open={i === 0}>
          <summary>
            <b>v{number}</b>
            <span>{title}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <ul>
            {changes.map((change) => <li key={change}>{change}</li>)}
          </ul>
        </details>
      ))}
    </section>
  )
}
