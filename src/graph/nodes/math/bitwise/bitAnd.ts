import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const bitAndNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.bitAnd',
  label: '按位与',
  name: '&',
  group: bitMathGroup,
  broadcast: true,
  search: ['整数与位运算', '比较与逻辑', '按位与', '非短路与', '&'],
  signatures: vectorizeSignatures([
    ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: '(a & b)' })),
    { inputs: [arg('a', 'bool', 1), arg('b', 'bool', 0)], output: 'bool', wgsl: '(a & b)' },
  ]),
})
