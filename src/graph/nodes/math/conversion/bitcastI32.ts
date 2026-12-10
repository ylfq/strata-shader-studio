import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, vectorizeSignatures } from '../helpers'

const numeric = ['scalar', 'int', 'uint'] as const

export const bitcastI32Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.bitcastI32',
  label: '位重解释 · i32',
  en: 'bitcast<i32>',
  name: 'bitcast<i32>',
  group: bitMathGroup,
  libraryName: 'bitcast<i32>',
  libraryGroup: '构造与转换',
  search: ['构造与转换', '位重解释', 'bitcast', 'i32'],
  signatures: vectorizeSignatures(
    numeric
      .filter(from => from !== 'int')
      .map(from => ({
        inputs: [arg('a', from, from === 'scalar' ? 1 : 1065353216)],
        output: 'int' as const,
        wgsl: ({ outWgsl }) => `bitcast<${outWgsl}>(a)`,
      })),
  ),
})
