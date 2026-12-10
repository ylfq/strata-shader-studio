import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, vectorizeSignatures } from '../helpers'

const numeric = ['scalar', 'int', 'uint'] as const

export const bitcastU32Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.bitcastU32',
  label: '位重解释 · u32',
  en: 'bitcast<u32>',
  name: 'bitcast<u32>',
  group: bitMathGroup,
  libraryName: 'bitcast<u32>',
  libraryGroup: '构造与转换',
  search: ['构造与转换', '位重解释', 'bitcast', 'u32'],
  signatures: vectorizeSignatures(
    numeric
      .filter(from => from !== 'uint')
      .map(from => ({
        inputs: [arg('a', from, from === 'scalar' ? 1 : 1065353216)],
        output: 'uint' as const,
        wgsl: ({ outWgsl }) => `bitcast<${outWgsl}>(a)`,
      })),
  ),
})
