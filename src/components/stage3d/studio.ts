import { BoxGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, type WebGLRenderer } from 'three'

/** 금속에 비칠 조명 스튜디오: 어두운 방에 긴 조명판 몇 개. 금속 모서리에 길고 또렷한 빛줄기가 생긴다. */
export function studio(renderer: WebGLRenderer) {
  const room = new Scene()
  const box = new BoxGeometry()
  const mats: MeshBasicMaterial[] = []
  const panel = (color: string, power: number, pos: [number, number, number], size: [number, number, number]) => {
    const mat = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide })
    const m = new Mesh(box, mat)
    m.position.set(...pos)
    m.scale.set(...size)
    m.lookAt(0, 0, 0)
    mats.push(mat)
    room.add(m)
  }
  panel('#98a2b3', 0.34, [0, 0, 0], [30, 30, 30]) // 방
  panel('#ffffff', 9, [0, 9, 0.5], [9, 2.2, 0.1]) // 천장 긴 조명
  panel('#ffffff', 6, [-8, 5, 4], [1.6, 8, 0.1])
  panel('#dfe8ff', 5, [8, 4, 3], [1.4, 8, 0.1])
  panel('#ff8a45', 5, [2, 2, -9], [10, 1.4, 0.1]) // 뒤쪽 주황
  panel('#e8eefc', 1.5, [3.5, 5.2, -7.5], [13, 3.4, 0.1]) // 윗면에 비치는 넓은 조명
  panel('#ffffff', 2, [0, 3, 10], [8, 2, 0.1])
  const pmrem = new PMREMGenerator(renderer)
  const target = pmrem.fromScene(room, 0.02)
  pmrem.dispose()
  box.dispose()
  for (const m of mats) m.dispose()
  return target
}
