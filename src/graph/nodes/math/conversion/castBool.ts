import { arg, scalarTypes } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, vectorizeSignatures } from '../helpers'

export const castBoolNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.castBool',
  label: '类型转换 · bool',
  en: 'bool(x)',
  name: 'bool',
  group: bitMathGroup,
  libraryName: 'bool',
  libraryGroup: '构造与转换',
  search: ['构造与转换', '类型转换', 'cast', '转为 bool', 'bool'],
  signatures: vectorizeSignatures(
    scalarTypes
      .filter(from => from !== 'bool')
      .map(from => ({
        inputs: [arg('a', from, 1)],
        output: 'bool' as const,
        wgsl: ({ outWgsl }) => `${outWgsl}(a)`,
      })),
  ),
})
