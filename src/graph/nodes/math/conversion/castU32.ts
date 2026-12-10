import { arg, scalarTypes } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, vectorizeSignatures } from '../helpers'

export const castU32Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.castU32',
  label: '类型转换 · u32',
  en: 'u32(x)',
  name: 'u32',
  group: bitMathGroup,
  libraryName: 'u32',
  libraryGroup: '构造与转换',
  search: ['构造与转换', '类型转换', 'cast', '转为 u32', 'u32'],
  signatures: vectorizeSignatures(
    scalarTypes
      .filter(from => from !== 'uint')
      .map(from => ({
        inputs: [arg('a', from, 1)],
        output: 'uint' as const,
        wgsl: ({ outWgsl }) => `${outWgsl}(a)`,
      })),
  ),
})
