/* ============================================================
 * チュートリアルの中身(紙芝居と、画面の案内)
 *
 * 文を直すときは、ここだけ直せばよい。
 * 画面の案内は、targets の上から順に「画面に見えている」ものを光らせる
 * (PC とスマホで、同じ役目のボタンの場所が違うため)。どれも見えなければ、fallback を真ん中に出す
 * ============================================================ */

// 紙芝居に出す動物の絵(スプライトシートの1行目を、順に切り替えて歩かせる)
export interface SpriteArt {
  src: string
  frameW: number // 1コマの大きさ(px)
  frameH: number
  label?: string // 絵の下に出す文字
  height: number // 画面に出す高さ(px)
}

export interface Slide {
  title: string
  text: string
  art: SpriteArt[] | 'mystery'
}

const ELEPHANT = '/sprites/animals/elephant'

export const SLIDES: Slide[] = [
  {
    title: 'ようこそ ZooTask へ',
    text: 'やることを片づけるたびに、動物が育つタスク管理アプリです。',
    art: [{ src: `${ELEPHANT}/baby-walk.png`, frameW: 128, frameH: 128, height: 112 }],
  },
  {
    title: 'タスクを終えると、動物が育つ',
    text: 'タスクを1つ完了すると、赤ちゃんがやってきます。4つで子供、9つで大人に育ちます。',
    art: [
      { src: `${ELEPHANT}/baby-walk.png`, frameW: 128, frameH: 128, height: 64, label: '1つ' },
      { src: `${ELEPHANT}/child-walk.png`, frameW: 128, frameH: 128, height: 80, label: '4つ' },
      { src: `${ELEPHANT}/adult-walk.png`, frameW: 192, frameH: 144, height: 92, label: '9つ' },
    ],
  },
  {
    title: '大人になったら、動物園へ',
    text: '大人に育った動物は、動物園に出して眺められます。いろいろな種類を育てると、新しいエリアが開園します。',
    art: [
      { src: '/sprites/animals/giraffe/adult-walk.png', frameW: 320, frameH: 320, height: 104 },
      { src: '/sprites/animals/lion/adult-walk.png', frameW: 320, frameH: 320, height: 80 },
    ],
  },
  {
    title: '使い方を見てみましょう',
    text: 'このあと、画面のボタンを順番に案内します。いつでも「スキップ」で終われます。',
    art: 'mystery',
  },
]

export interface TourTarget {
  selector: string
  text?: string // この場所を光らせるときだけ、説明を変える(スマホ向けなど)
}

export interface TourStep {
  title: string
  text: string
  targets: TourTarget[]
  fallback?: string // 光らせる場所がないときの説明
}

export const TOUR_STEPS: TourStep[] = [
  {
    title: 'タスクを追加',
    text: 'ここから、やることを登録します。期限・優先度・タグも付けられます。',
    targets: [{ selector: '.tl-header .tl-add-btn' }, { selector: '.tl-fab' }],
  },
  {
    title: 'タスクを完了',
    text: '丸を押すと完了です。5秒の間は「元に戻す」で取り消せます。',
    targets: [{ selector: '.tl-item:not(.done) .tl-checkbox' }],
    fallback: 'タスクを作ると、左に丸が出ます。丸を押すと完了です。5秒の間は「元に戻す」で取り消せます。',
  },
  {
    title: '動物が育つ',
    text: 'タスクを完了すると、ここで動物が育ちます。成長ゲージがたまると、子供・大人に育ちます。',
    targets: [
      { selector: '.tl-game' },
      {
        selector: '.tl-game-handle',
        text: '「育成中」を押すと、育てている動物を見られます。タスクを完了するたびに育ちます。',
      },
    ],
  },
  {
    title: '見方を切り替える',
    text: 'リスト・カレンダー・マトリクスで見方を切り替えられます。ポモドーロでは、集中する時間を計れます。',
    targets: [
      { selector: '.tl-view-tabs' },
      {
        selector: '.tabbar',
        text: '下のタブで、リスト・カレンダー・マトリクスに切り替えられます。ポモドーロでは、集中する時間を計れます。',
      },
    ],
  },
  {
    title: 'タグで分ける',
    text: 'タグで、タスクをジャンル分けできます。押すと、そのタグのタスクだけを表示します。「タグを編集」で増やせます。',
    targets: [
      { selector: '.tag-nav' },
      {
        selector: '.topbar-menu',
        text: 'メニューには、タグと検索があります。タグで、タスクを分けて表示できます。',
      },
    ],
  },
  {
    title: '動物園',
    text: '大人に育った動物は、動物園に出して眺められます。さあ、最初のタスクを作ってみましょう!',
    targets: [{ selector: '.sidebar-zoo-btn' }, { selector: '.tabbar-item[href="/zoo/map"]' }],
  },
]
