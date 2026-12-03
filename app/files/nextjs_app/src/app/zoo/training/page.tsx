import { ZooScreen } from '@/components/zoo/ZooScreen'

// 育成パネル。動物園の画面の上に、育成パネルを開いた状態で表示する(中身は components/zoo/IkuseiView.tsx)
export default function IkuseiPage() {
  return <ZooScreen initialPanel="training" />
}
