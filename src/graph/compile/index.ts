import { mathByKind, type MathKind } from '../../math/registry'
import { componentKeys, isSplit } from '../catalog'
import { indexGraph, type GraphIndex } from '../topology'
import { splitInputs, type Edge, type Graph, type Kind } from '../types'
import { createBuiltinCompiler } from './builtins'
import { createInputs } from './inputs'
import { compileMath, compileSplit } from './math'
import { gray, setGray, type Lanes, type Sample, type ScalarOps, type Step } from './operations'

function isMath(kind: Kind): kind is MathKind {
  return kind.startsWith('wgsl.')
}

function isGraphIndex(source: Graph | GraphIndex): source is GraphIndex {
  return 'incoming' in source
}

/**
 * 从目标逆向收集依赖，按上游到下游的顺序构造着色器表达式树。
 */
export function compileGraph<T>(
  source: Graph | GraphIndex,
  targetId: string,
  ops: ScalarOps<T>,
  wrapLane?: (lane: T) => T,
): Sample<T> {
  const { nodes, incoming } = isGraphIndex(source) ? source : indexGraph(source)
  const zero = ops.n(0)
  const uv = gray(zero),
    black = gray(zero)
  let time = zero
  const steps: Step[] = []
  const compileBuiltin = createBuiltinCompiler(ops, uv, () => time, steps)
  const slots = new Map<string, Lanes<T>>()
  const active = new Set<string>()
  const components = new Map<string, Map<string, Lanes<T>>>()

  function readEdge(edge: Edge): Lanes<T> {
    if (active.has(edge.from)) return black
    const vector = compile(edge.from)
    if (edge.output === undefined) return vector

    // 每个命名输出只创建一次投影。多个下游读取同一分量时共享结果。
    let ports = components.get(edge.from)
    if (!ports) {
      ports = new Map()
      components.set(edge.from, ports)
    }
    const previous = ports.get(edge.output)
    if (previous) return previous
    const index = componentKeys.indexOf(edge.output)
    const lane = gray(zero)
    steps.push(() => setGray(lane, vector[index]!))
    ports.set(edge.output, lane)
    return lane
  }

  function compile(id: string): Lanes<T> {
    const previous = slots.get(id)
    if (previous) return previous
    const node = nodes.get(id)
    if (!node) return black
    active.add(id)
    const sources = new Map<string, Lanes<T>>()
    for (const [key, edge] of incoming.get(id) ?? []) sources.set(key, readEdge(edge))
    const inputs = createInputs(node, ops, sources, steps)
    let out: Lanes<T>
    if (isSplit(node.kind)) {
      out = compileSplit(splitInputs[node.kind], inputs, ops, steps)
    } else if (isMath(node.kind)) {
      const spec = mathByKind[node.kind]
      out = spec ? compileMath(spec, inputs, ops, steps) : black
    } else {
      out = compileBuiltin(node.kind, inputs)
      if (wrapLane) {
        const raw = out
        const bound = gray(zero)
        steps.push(() => {
          const unique = raw[0] === raw[1] && raw[1] === raw[2]
          if (unique) setGray(bound, wrapLane(raw[0]))
          else {
            bound[0] = wrapLane(raw[0])
            bound[1] = wrapLane(raw[1])
            bound[2] = wrapLane(raw[2])
          }
        })
        out = bound
      }
    }
    active.delete(id)
    slots.set(id, out)
    return out
  }
  const result = compile(targetId)
  return (u, v, seconds = zero) => {
    uv[0] = u
    uv[1] = v
    time = seconds
    for (const step of steps) step()
    return result
  }
}
