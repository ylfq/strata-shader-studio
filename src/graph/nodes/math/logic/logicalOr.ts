import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, logicMathGroup } from '../helpers'

export const logicalOrNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.logicalOr',
  label: '逻辑或',
  name: '||',
  group: logicMathGroup,
  signatures: [{ inputs: [arg('a', 'bool', 1), arg('b', 'bool', 0)], output: 'bool', wgsl: '(a || b)' }],
})
