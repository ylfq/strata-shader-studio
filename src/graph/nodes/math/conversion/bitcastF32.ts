import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, vectorizeSignatures } from '../helpers'

const numeric = ['scalar', 'int', 'uint'] as const

export const bitcastF32Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.bitcastF32',
  label: '位重解释 · f32',
  en: 'bitcast<f32>',
  name: 'bitcast<f32>',
  group: bitMathGroup,
  libraryName: 'bitcast<f32>',
  libraryGroup: '构造与转换',
  search: ['构造与转换', '位重解释', 'bitcast', 'f32'],
  signatures: vectorizeSignatures(
    numeric
      .filter(from => from !== 'scalar')
      .map(from => ({
        inputs: [arg('a', from, 1065353216)],
        output: 'scalar' as const,
        wgsl: ({ outWgsl }) => `bitcast<${outWgsl}>(a)`,
      })),
  ),
})
