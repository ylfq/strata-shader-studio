import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, logicMathGroup } from '../helpers'

export const logicalAndNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.logicalAnd',
  label: '逻辑与',
  name: '&&',
  group: logicMathGroup,
  signatures: [{ inputs: [arg('a', 'bool', 1), arg('b', 'bool', 0)], output: 'bool', wgsl: '(a && b)' }],
})
