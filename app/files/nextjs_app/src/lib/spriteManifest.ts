// このファイルは scripts/sprites.mjs(npm run sprites)が自動で作ります。手で書き換えないでください。
// public/sprites/animals/ にある、動物ごと・成長段階ごとのスプライトの動作の一覧

import type { Stage } from '@/lib/zooAreas'

export const SPRITE_MANIFEST: Record<string, Partial<Record<Stage, readonly string[]>>> = {
  'crocodile': { BABY: ['swim', 'walk'], CHILD: ['swim', 'walk'], ADULT: ['swim', 'walk'] },
  'elephant': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'flamingo': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'giraffe': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'gorilla': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'hippo': { BABY: ['swim', 'walk'], CHILD: ['swim', 'walk'], ADULT: ['swim', 'walk'] },
  'lion': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'monkey': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'parrot': { BABY: ['flap', 'walk'], CHILD: ['fly', 'walk'], ADULT: ['fly', 'walk'] },
  'penguin': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'polar-bear': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
  'seal': { BABY: ['walk'], CHILD: ['walk'], ADULT: ['walk'] },
}
