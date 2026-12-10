/**
 * 节点连线三次贝塞尔路径计算工具。
 * 在画布缩放前的世界坐标系中生成平滑连线：控制柄长度按端点欧氏距离的 0.5 倍计算，
 * 并受 `max(40, |dx| * 0.8)` 钳制，防止垂直跨度大时曲线过度外鼓，同时保证近距离连接仍有优雅弧度。
 */

/** 二维画布/视口坐标点。 */
export type Point = { x: number; y: number }

/** 控制柄与端点直线距离的基础比例系数。 */
const handleRatio = 0.5
/** 控制柄相对于两端点 x 轴水平间距的最大比例上限。 */
const maxHandleXRatio = 0.8
/** 控制柄的最小水平长度钳制值（世界像素）。 */
const minHandle = 40

/** 根据输出端口与输入端口的世界坐标，生成三次贝塞尔 SVG `d` 路径字符串。 */
export function wirePath(output: Point, input: Point): string {
  const dx = input.x - output.x
  const dy = input.y - output.y
  const maxHandle = Math.max(minHandle, Math.abs(dx) * maxHandleXRatio)
  const handle = Math.min(Math.hypot(dx, dy) * handleRatio, maxHandle)
  return `M ${output.x} ${output.y} C ${output.x + handle} ${output.y}, ${input.x - handle} ${input.y}, ${input.x} ${input.y}`
}
