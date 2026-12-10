import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, intSigs, scalarMathGroup, vectorizeSignatures } from '../helpers'

export const negateNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.negate',
  label: '取负',
  name: '-',
  en: 'negate',
  group: scalarMathGroup,
  libraryName: 'negate',
  search: ['算术', '取负', 'negate', '-'],
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.5)], output: 'scalar', wgsl: '(-a)' },
    ...intSigs(({ a }, type) => ({ inputs: [a], output: type, wgsl: '(-a)' }), ['int']),
  ]),
})
