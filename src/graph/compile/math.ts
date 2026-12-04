import { laneCount, type MathSpec, type VectorType } from '../../math/types'
import type { NodeInputs } from './inputs'
import { gray, setGray, type Lanes, type ScalarOps, type Step } from './operations'

/** 普通数学函数返回一个值，按签名分量数传递给 WGSL 后端。 */
export function compileMath<T>(
  spec: MathSpec,
  inputs: NodeInputs<T>,
  ops: ScalarOps<T>,
  steps: Step[]
): Lanes<T> {
  const out = gray(ops.n(0))
  const sources = spec.inputs.map(p => inputs.typedInput(p.key, p.type, p.defaults))
  const args = spec.inputs.map((p, i) => sources[i]!.slice(0, laneCount(p.type)))
  const evaluate = () => {
    for (let i = 0; i < args.length; i++) {
      const row = args[i]!,
        source = sources[i]!
      for (let j = 0; j < row.length; j++) row[j] = source[j]!
    }
    const values = ops.math(spec, args)
    for (let i = 0; i < values.length; i++) out[i] = values[i]!
    if (values.length === 1) setGray(out, out[0])
  }
  if (spec.inputs.some(p => inputs.connected(p.key))) steps.push(evaluate)
  else evaluate()
  return out
}

/** 拆分节点只维护一份向量。具体输出由读取连线的一方按名称投影。 */
export function compileSplit<T>(
  type: VectorType,
  inputs: NodeInputs<T>,
  ops: ScalarOps<T>,
  steps: Step[]
): Lanes<T> {
  const out = gray(ops.n(0)),
    width = laneCount(type)
  const source = inputs.typedInput('a', type, Array<number>(width).fill(0))
  const evaluate = () => {
    for (let i = 0; i < width; i++) out[i] = source[i]!
  }
  if (inputs.connected('a')) steps.push(evaluate)
  else evaluate()
  return out
}
