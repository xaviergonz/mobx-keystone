import { fromSnapshot, getSnapshot, Model, model, objectMap, tProp, types } from "../../../src"
import { resolveTypeChecker } from "../../../src/types/resolveTypeChecker"
import { TypeChecker, TypeCheckerBaseType, TypeInfo } from "../../../src/types/TypeChecker"
import { getMobxVersion } from "../../../src/utils"

const processedType = new TypeChecker(
  TypeCheckerBaseType.Any,
  () => null,
  () => "processed",
  (t) => new TypeInfo(t),
  () => processedType,
  (value) => ({ value }),
  (value) => value.value
)

test.each([
  types.record(processedType as never),
  types.object(() => ({ ["__proto__"]: processedType as never })),
])("snapshot processors preserve own __proto__ properties", (type) => {
  const checker = resolveTypeChecker(type)
  const input = { ["__proto__"]: 123 }
  const processed = checker.fromSnapshotProcessor(input) as Record<string, unknown>
  expect(Object.getPrototypeOf(processed)).toBe(Object.prototype)
  expect(Object.keys(processed)).toEqual(["__proto__"])
  expect(Object.getOwnPropertyDescriptor(processed, "__proto__")?.value).toEqual({ value: 123 })
  const output = checker.toSnapshotProcessor(processed)
  expect(Object.getPrototypeOf(output)).toBe(Object.prototype)
  expect(output).toEqual(input)
})

test("objectMap snapshot processors preserve an own __proto__ entry in both directions", () => {
  const checker = resolveTypeChecker(types.objectMap(processedType as never))
  const items: Record<string, unknown> = {}
  Object.defineProperty(items, "__proto__", {
    value: 123,
    enumerable: true,
    writable: true,
    configurable: true,
  })
  items.a = 456

  const processed = checker.fromSnapshotProcessor({ items }) as { items: Record<string, unknown> }
  expect(Object.getPrototypeOf(processed.items)).toBe(Object.prototype)
  expect(Object.keys(processed.items)).toEqual(["__proto__", "a"])
  expect(Object.getOwnPropertyDescriptor(processed.items, "__proto__")?.value).toEqual({
    value: 123,
  })
  expect(processed.items.a).toEqual({ value: 456 })

  const output = checker.toSnapshotProcessor(processed) as { items: Record<string, unknown> }
  expect(Object.getPrototypeOf(output.items)).toBe(Object.prototype)
  expect(Object.keys(output.items)).toEqual(["__proto__", "a"])
  expect(Object.getOwnPropertyDescriptor(output.items, "__proto__")?.value).toBe(123)
  expect(output.items.a).toBe(456)
})

test.skipIf(getMobxVersion() === 4)(
  "typed objectMap snapshot processors preserve an own __proto__ entry",
  () => {
    @model("snapshotPropertyNames/Item")
    class Item extends Model({ n: tProp(types.number) }) {}

    @model("snapshotPropertyNames/Holder")
    class Holder extends Model({
      map: tProp(types.objectMap(types.model(Item)), () => objectMap<Item>()),
    }) {}

    const holder = new Holder({})
    holder.map.set("__proto__", new Item({ n: 1 }))
    holder.map.set("a", new Item({ n: 2 }))

    const sn = getSnapshot(holder)
    expect(Object.keys(sn.map.items)).toEqual(["__proto__", "a"])

    // the item type has a snapshot processor, so the items are copied on the way in
    const copy = fromSnapshot(Holder, sn)
    expect([...copy.map.keys()]).toEqual(["__proto__", "a"])
    expect(copy.map.get("__proto__")?.n).toBe(1)
    expect(Object.getPrototypeOf(copy.map.items)).toBe(Object.prototype)

    const copySn = getSnapshot(copy)
    expect(Object.keys(copySn.map.items)).toEqual(["__proto__", "a"])
    expect(Object.getPrototypeOf(copySn.map.items)).toBe(Object.prototype)
    expect(Object.getOwnPropertyDescriptor(copySn.map.items, "__proto__")?.value.n).toBe(1)
  }
)
