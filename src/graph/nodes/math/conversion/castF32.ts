import { arg, scalarTypes } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, vectorizeSignatures } from '../helpers'

export const castF32Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.castF32',
  label: '类型转换 · f32',
  en: 'f32(x)',
  name: 'f32',
  group: bitMathGroup,
  libraryName: 'f32',
  libraryGroup: '构造与转换',
  search: ['构造与转换', '类型转换', 'cast', '转为 f32', 'f32'],
  signatures: vectorizeSignatures(
    scalarTypes
      .filter(from => from !== 'scalar')
      .map(from => ({
        inputs: [arg('a', from, 1)],
        output: 'scalar' as const,
        wgsl: ({ outWgsl }) => `${outWgsl}(a)`,
      })),
  ),
})
