import test from "node:test"
import assert from "node:assert/strict"
import { cameraFor, closestRoom, makeHall } from "../phone/workflowworld.js"

const project = { id: "p", title: "Orchard", status: "Running" }

test("A project without recorded workers has exactly one standing lead", () => {
  const hall = makeHall(project, [])
  assert.deepEqual(hall.rooms, [project])
  assert.equal(hall.stations.length, 1)
  const { x, y } = hall.entrance
  assert.equal(closestRoom(hall, x, y).seat, 0)
  assert.equal(closestRoom(hall, x - 100, y), undefined)
})

test("The Factory canvas keeps one project and independently selectable archive desks", () => {
  const crew = Array.from({ length: 25000 }, (_, i) => ({ id: "w" + i, title: "Worker", status: "Done" }))
  const hall = makeHall(project, crew)
  assert.equal(hall.rooms.length, 1)
  assert.equal(hall.stations.length, crew.length + 1)
  const camera = cameraFor(hall, hall.entrance, 440, 244)
  let previousY = hall.entrance.y
  for (const [i, worker] of crew.entries()) {
    const { x, y } = hall.stations[i + 1]
    assert.ok(y <= previousY && y > 45)
    previousY = y
    if (i < 6) assert.ok(x > camera.x && x < camera.x + 440 && y > camera.y && y < camera.y + 244)
    assert.equal(closestRoom(hall, x, y - 38, 35).id, worker.id)
    assert.equal(closestRoom(hall, x, y - 12, 35).id, worker.id)
    assert.equal(closestRoom(hall, x, y + 19).id, worker.id)
  }
})
