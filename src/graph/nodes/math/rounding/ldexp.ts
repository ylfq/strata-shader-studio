import { arg, laneCount } from '../../../../math/types'
import type { NodeDefinition } from '../../../types'
import { defineMathNode, floatArg, scalarMathGroup, vectorizeSignatures, type WgslTemplate } from '../helpers'

// 分段计算 2 的幂，避免中间值过早溢出；标量与向量均直接走原生 WGSL。
const nativeLdexp: WgslTemplate = ({ inWgsl, outWgsl, outputType }) => {
  if (laneCount(outputType) === 1) {
    return {
      wgsl: 'let e = clamp(b, -300, 128); let first = clamp(e, -126, 127); return (a * exp2(f32(first))) * exp2(f32(e - first));',
      wgslBody: true,
    }
  }
  const bWgsl = inWgsl[1]!
  return {
    wgsl: `let e = clamp(b, ${bWgsl}(-300), ${bWgsl}(128)); let first = clamp(e, ${bWgsl}(-126), ${bWgsl}(127)); return (a * exp2(${outWgsl}(first))) * exp2(${outWgsl}(e - first));`,
    wgslBody: true,
  }
}

export const ldexpNode: NodeDefinition = defineMathNode({
  kind: 'wgsl.ldexp',
  label: '按二次幂缩放',
  name: 'ldexp',
  group: scalarMathGroup,
  broadcast: true,
  signatures: vectorizeSignatures([
    { inputs: [floatArg('a', 0.75, '尾数'), arg('b', 'int', 3, '指数')], output: 'scalar', wgsl: nativeLdexp },
  ]),
})
