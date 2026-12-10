import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, logicMathGroup, vectorizeSignatures } from '../helpers'

export const selectNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.select',
  label: '条件选择',
  name: 'select',
  group: logicMathGroup,
  broadcast: true,
  nativeScalarInputs: [2],
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0), floatArg('b', 1), arg('c', 'bool', 1, '条件')], output: 'scalar', wgsl: 'select(a, b, c)' },
    ...intSigs(({ a, b }, type) => ({
      inputs: [a, b, arg('c', 'bool', 1, '条件')],
      output: type,
      wgsl: 'select(a, b, c)',
    })),
    { inputs: [arg('a', 'bool', 1), arg('b', 'bool', 0), arg('c', 'bool', 1, '条件')], output: 'bool', wgsl: 'select(a, b, c)' },
  ]),
})
