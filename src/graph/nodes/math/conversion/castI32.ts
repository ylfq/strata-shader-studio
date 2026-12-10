import { arg, scalarTypes } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, vectorizeSignatures } from '../helpers'

export const castI32Node: NodeDefinition = defineMathNode({
  kind: 'wgsl.castI32',
  label: '类型转换 · i32',
  en: 'i32(x)',
  name: 'i32',
  group: bitMathGroup,
  libraryName: 'i32',
  libraryGroup: '构造与转换',
  search: ['构造与转换', '类型转换', 'cast', '转为 i32', 'i32'],
  signatures: vectorizeSignatures(
    scalarTypes
      .filter(from => from !== 'int')
      .map(from => ({
        inputs: [arg('a', from, 1)],
        output: 'int' as const,
        wgsl: ({ outWgsl }) => `${outWgsl}(a)`,
      })),
  ),
})
