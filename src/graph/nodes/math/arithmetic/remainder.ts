import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const remainderNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.remainder',
  label: '取余',
  name: '%',
  group: scalarMathGroup,
  broadcast: true,
  nativeScalarInputs: 'binary',
  search: ['算术', '浮点余数', '余数', 'remainder', '%'],
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.5), floatArg('b', 2)], output: 'scalar', wgsl: '(a % b)' },
    ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: '(a % b)' })),
  ]),
})
