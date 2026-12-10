import type { NodeDefinition } from '../../../types'
import { matrixColumnNode } from './column'
import { matrixTransposeNode } from './transpose'
import { matrixDeterminantNode } from './determinant'

export {
  matrixColumnNode,
  matrixTransposeNode,
  matrixDeterminantNode,
}

export const matrixNodes: readonly NodeDefinition[] = [
  matrixColumnNode,
  matrixTransposeNode,
  matrixDeterminantNode,
]
