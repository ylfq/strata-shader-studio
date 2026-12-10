import type { NodeDefinition } from '../../types'
import { mixNode } from './mix'
import { multiplyNode } from './multiply'
import { rampNode } from './ramp'

export { mixNode, multiplyNode, rampNode }

export const colorNodes: readonly NodeDefinition[] = [rampNode, mixNode, multiplyNode]
