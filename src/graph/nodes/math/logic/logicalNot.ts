import { arg } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, logicMathGroup, vectorizeSignatures } from '../helpers'

export const logicalNotNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.logicalNot',
  label: '逻辑非',
  name: '!',
  group: logicMathGroup,
  signatures: vectorizeSignatures([{ inputs: [arg('a', 'bool', 1)], output: 'bool', wgsl: '(!a)' }]),
})
