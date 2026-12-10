import { arg, laneCount } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { bitMathGroup, defineMathNode, intSigs, vectorizeSignatures } from '../helpers'

export const shiftRightNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.shiftRight',
  label: '右移',
  name: '>>',
  group: bitMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures(
    intSigs(({ a }, type) => ({
      inputs: [a, arg('b', 'uint', 3, '位移')],
      output: type,
      wgsl: ({ inWgsl, inputTypes }) => {
        const mask = laneCount(inputTypes[1]!) === 1 ? '31u' : `${inWgsl[1]}(31u)`
        return `(a >> (b & ${mask}))`
      },
    })),
  ),
})
