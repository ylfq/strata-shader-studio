import { laneCount } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import {
  defineMathNode,
  floatArg,
  intSigs,
  shortcutMathColor,
  shortcutMathGroup,
  vectorizeSignatures,
  type WgslTemplate,
} from '../helpers'

const safeFloatDivide: WgslTemplate = ({ inputTypes, outWgsl }) => {
  const aIsScalar = laneCount(inputTypes[0]!) === 1
  const bIsScalar = laneCount(inputTypes[1]!) === 1
  const zeroB = bIsScalar ? '0.0' : `${outWgsl}(0.0)`
  const oneB = bIsScalar ? '1.0' : `${outWgsl}(1.0)`
  const zeroOut = aIsScalar && bIsScalar ? '0.0' : `${outWgsl}(0.0)`
  return {
    wgsl: `let isZero = b == ${zeroB}; let safe = select(b, ${oneB}, isZero); return select(a / safe, ${zeroOut}, isZero);`,
    wgslBody: true,
  }
}

export const divideNode: NodeDefinition = defineMathNode({
  kind: 'divide',
  label: '除法',
  en: 'Divide',
  name: '/',
  group: shortcutMathGroup,
  color: shortcutMathColor,
  icon: 'divide',
  formula: 'A ÷ B',
  description: '计算 A 除以 B。浮点除数为零时输出零。',
  quickSearch: false,
  broadcast: true,
  nativeScalarInputs: 'binary',
  search: ['算术', 'divide', '÷', '/'],
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 1), floatArg('b', 1)], output: 'scalar', wgsl: safeFloatDivide },
    ...intSigs(({ a, b }, type) => ({ inputs: [a, b], output: type, wgsl: '(a / b)' })),
  ]),
})
