import { arg, op, type MathSpec } from '../../../math/types'
import { splitOutput } from '../../compile/operations'
import { defineNode, type SignatureSpec } from '../../define'
import type { NodeCompiler, NodeDefinition } from '../../types'
import { jitterParam, noiseGroup, seedParam, voronoi2Helper, voronoi3Helper } from './helpers'

const voronoiParams = [jitterParam(), seedParam()]

const voronoiSignatures: SignatureSpec[] = (
  [
    { id: 'uv', dim: 2, includes: [voronoi2Helper], fn: 'strataVoronoi2' },
    { id: 'color', dim: 3, includes: [voronoi3Helper], fn: 'strataVoronoi3' },
  ] as const
).map(({ id, dim, includes, fn }) => {
  const mathSpec: MathSpec = op(
    `voronoiNoise:${id}`,
    '细胞噪声',
    `Voronoi ${dim}D`,
    noiseGroup,
    [arg('coord', id, 0, '坐标'), arg('jitter', 'scalar', 1, '随机度'), arg('seed', 'scalar', 0, '随机种子')],
    'color',
    `${fn}(coord, jitter, seed)`,
    { wgslIncludes: includes },
  )

  const compile: NodeCompiler = ({ uv, ops, inputs }) => {
    const defaultCoord = dim === 2 ? uv : ops.vec('color', ops.comp(uv, 'x'), ops.comp(uv, 'y'), ops.n(0))
    const coord = inputs.input('coord', defaultCoord)
    const raw = ops.let(
      ops.math(mathSpec, [coord, inputs.typed('jitter', 'scalar', [1]), inputs.typed('seed', 'scalar', [0])]),
    )
    const clamp01 = (v: ReturnType<typeof ops.let>) => ops.min(ops.n(1), ops.max(ops.n(0), v))
    const f1 = ops.let(clamp01(ops.comp(raw, 'x')))
    const f2 = ops.let(clamp01(ops.comp(raw, 'y')))
    const cell = ops.comp(raw, 'z')
    return splitOutput(f1, { f1, f2, cell })
  }

  return {
    id,
    en: `Voronoi ${dim}D`,
    inputs: [{ key: 'coord', label: '坐标', type: id }],
    outputs: [
      { key: 'f1', label: 'F1', type: 'scalar' },
      { key: 'f2', label: 'F2', type: 'scalar' },
      { key: 'cell', label: '细胞值', type: 'scalar' },
    ],
    params: voronoiParams,
    previewType: 'scalar',
    compile,
  }
})

export const voronoiNoiseNode: NodeDefinition = defineNode({
  kind: 'voronoiNoise',
  label: '细胞噪声',
  en: 'Voronoi Noise',
  group: noiseGroup,
  color: '#8cb6ac',
  description: 'Worley / Voronoi 细胞噪声，单次计算同时输出最近特征点距离 F1、次近距离 F2 与晶胞随机值。',
  defaultPreview: true,
  spatial: connected => !connected.has('coord'),
  previewType: 'scalar',
  signatures: voronoiSignatures,
  overloadable: true,
  signatureSelectable: true,
  compile({ ops }) {
    return ops.zero('scalar')
  },
})
