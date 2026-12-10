export type Point = { x: number; y: number }

// 控制柄长度按缩放前的画布坐标与端点距离成比例计算。
const handleRatio = 0.5

export function wirePath(output: Point, input: Point): string {
  const handle = Math.hypot(input.x - output.x, input.y - output.y) * handleRatio
  return `M ${output.x} ${output.y} C ${output.x + handle} ${output.y}, ${input.x - handle} ${input.y}, ${input.x} ${input.y}`
}
