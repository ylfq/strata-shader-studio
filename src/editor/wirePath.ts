export type Point = { x: number; y: number }

// 控制柄长度使用缩放前的画布坐标，短连线也要保持两端的水平切线。
const minHandleLength = 36
const handleRatio = 0.5

export function wirePath(output: Point, input: Point): string {
  const distance = Math.hypot(input.x - output.x, input.y - output.y)
  const handle = Math.max(minHandleLength, distance * handleRatio)
  return `M ${output.x} ${output.y} C ${output.x + handle} ${output.y}, ${input.x - handle} ${input.y}, ${input.x} ${input.y}`
}
