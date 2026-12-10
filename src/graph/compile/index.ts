import { components } from '../../math/types'
import { definitionOf, nodeSignature, outputTypeOf } from '../catalog'
import { indexGraph, type GraphIndex } from '../topology'
import type { Edge, Graph, PortType } from '../types'
import { createInputs, type InputSource } from './inputs'
import { isSplitOutput, type NodeOutput, type ShaderOps } from './operations'

function isGraphIndex(source: Graph | GraphIndex): source is GraphIndex {
  return 'incoming' in source
}

/**
 * 从目标逆向收集依赖，按上游到下游的顺序统一调用各节点（及当前解析签名）的 compile 构造表达式图。
 * 只有拆分节点（split）内部产出多通道 lanes；其余所有节点全链路直接传递强类型原生值。
 */
export function compileGraph<T>(
  source: Graph | GraphIndex,
  targetId: string,
  ops: ShaderOps<T>,
  uv: T,
  seconds: T,
  targetOutput?: string,
): T {
  const { nodes, incoming } = isGraphIndex(source) ? source : indexGraph(source)
  const outputs = new Map<string, NodeOutput<T>>()
  const active = new Set<string>()

  function readOutput(result: NodeOutput<T>, output: string | undefined, emitted: PortType): T {
    if (output === undefined) return isSplitOutput(result) ? result.value : result
    if (isSplitOutput(result)) return result.lanes[output] ?? ops.zero(emitted)
    const index = (components as readonly string[]).indexOf(output)
    return index >= 0 ? ops.comp(result, components[index]!) : ops.zero(emitted)
  }

  function readEdge(edge: Edge, emitted: PortType): T {
    if (active.has(edge.from)) return ops.zero(emitted)
    return readOutput(compile(edge.from), edge.output, emitted)
  }

  function compile(id: string): NodeOutput<T> {
    const cached = outputs.get(id)
    if (cached !== undefined) return cached
    const node = nodes.get(id)
    if (!node) return ops.zero('color')
    active.add(id)
    const sources = new Map<string, InputSource<T>>()
    for (const [key, edge] of incoming.get(id) ?? []) {
      const emitted = outputTypeOf(nodes.get(edge.from), edge.output) ?? 'scalar'
      sources.set(key, { value: readEdge(edge, emitted), type: emitted })
    }
    const definition = definitionOf(node.kind)
    const signature = nodeSignature(node)
    const inputs = createInputs(node, signature.defaults, ops, sources)
    const compiler = signature.compile ?? definition.compile
    const out = compiler({ node, signature, uv, time: seconds, ops, inputs })
    active.delete(id)
    outputs.set(id, out)
    return out
  }

  const emitted = outputTypeOf(nodes.get(targetId), targetOutput) ?? 'scalar'
  return readOutput(compile(targetId), targetOutput, emitted)
}
