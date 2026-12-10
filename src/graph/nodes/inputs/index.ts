import type { NodeDefinition } from '../../types'
import { timeNode } from './time'
import { uvNode } from './uv'
import { valueNode } from './value'

export { timeNode, uvNode, valueNode }

export const inputNodes: readonly NodeDefinition[] = [uvNode, timeNode, valueNode]
