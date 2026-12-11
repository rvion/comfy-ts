import { type } from 'arktype'
import type { IsEqual } from 'src/types/index.ts'
import { type LiteGraphLinkID, LiteGraphLinkID_ } from 'src/litegraph/LiteGraphLinkID.ts'
import { type LiteGraphSlotIndex, LiteGraphSlotIndex_ } from 'src/litegraph/LiteGraphSlotIndex.ts'

export type LiteGraphNodeOutput = {
   name: string
   type: string // 'CONDITIONING'
   links?: LiteGraphLinkID[] | null // unconnected outputs may omit the key
   shape?: number | null // '2D'; the Pruna api templates write null
   slot_index?: LiteGraphSlotIndex | null // the official fibo2 templates write null
}

export const LiteGraphNodeOutput_ark = type({
   name: 'string',
   type: 'string',
   'links?': LiteGraphLinkID_.array().or(type.null),
   'shape?': 'number | null',
   'slot_index?': LiteGraphSlotIndex_.or(type.null),
})

true satisfies IsEqual<LiteGraphNodeOutput, typeof LiteGraphNodeOutput_ark.infer>
