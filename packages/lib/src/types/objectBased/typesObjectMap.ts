import { modelTypeKey } from "../../model/metadata"
import { modelInfoByClass } from "../../modelShared/modelInfo"
import { isObject, setProtoProp } from "../../utils"
import { withErrorPathSegment } from "../../utils/errorDiagnostics"
import { ObjectMap } from "../../wrappers/ObjectMap"
import { getTypeInfo } from "../getTypeInfo"
import { resolveStandardType, resolveTypeChecker } from "../resolveTypeChecker"
import type { AnyStandardType, AnyType, ModelType, TypeToData } from "../schemas"
import {
  lateTypeChecker,
  snapshotProcessorPlan,
  TypeChecker,
  TypeCheckerBaseType,
  TypeInfo,
  type TypeInfoGen,
} from "../TypeChecker"
import { TypeCheckError } from "../TypeCheckError"
import { resolveCodecSupport } from "../utility/typesCodec"
import { typesObject } from "./typesObject"
import { typesRecord } from "./typesRecord"

function processItems(
  items: Record<string, unknown>,
  itemProcessor: (item: unknown) => unknown
): Record<string, unknown> {
  const newItems: Record<string, unknown> = {}
  withErrorPathSegment("items", () => {
    for (const k of Object.keys(items)) {
      const item = withErrorPathSegment(k, () => itemProcessor(items[k]))
      // a plain assignment to "__proto__" would set the prototype instead of adding an entry
      if (k === "__proto__") setProtoProp(newItems, item)
      else newItems[k] = item
    }
  })
  return newItems
}

/**
 * A type that represents an object-like map ObjectMap.
 *
 * Example:
 * ```ts
 * const numberMapType = types.objectMap(types.number)
 * ```
 *
 * @template T Value type.
 * @param valueType Value type.
 * @returns
 */
export function typesObjectMap<T extends AnyType>(
  valueType: T
): ModelType<ObjectMap<TypeToData<T>>> {
  const resolvedValueType = resolveStandardType(valueType)
  const typeInfoGen: TypeInfoGen = (t) => new ObjectMapTypeInfo(t, resolvedValueType)
  return lateTypeChecker(() => {
    const modelInfo = modelInfoByClass.get(ObjectMap)!

    const valueChecker = resolveTypeChecker(resolvedValueType)
    const valueSupport = resolveCodecSupport(resolvedValueType)
    const storedValueChecker = resolveTypeChecker(valueSupport.storedType)

    const getTypeName = (...recursiveTypeCheckers: TypeChecker[]) =>
      `ObjectMap<${valueChecker.getTypeName(...recursiveTypeCheckers, valueChecker)}>`

    const dataTypeChecker = typesObject(() => ({
      items: typesRecord(valueSupport.storedType as any),
    }))
    const resolvedDataTypeChecker = resolveTypeChecker(dataTypeChecker)

    const thisTc: TypeChecker = new TypeChecker(
      TypeCheckerBaseType.Object,

      (obj, path, typeCheckedValue) => {
        if (!(obj instanceof ObjectMap)) {
          return new TypeCheckError({
            path,
            expectedTypeName: getTypeName(thisTc),
            actualValue: obj,
            typeCheckedValue,
          })
        }

        return resolvedDataTypeChecker.check(obj.$, path, typeCheckedValue)
      },

      getTypeName,
      typeInfoGen,

      (obj) => {
        if (!isObject(obj)) {
          return null
        }

        if (obj[modelTypeKey] !== undefined) {
          // fast check
          return obj[modelTypeKey] === modelInfo.name ? thisTc : null
        }

        return resolvedDataTypeChecker.snapshotType(obj) ? thisTc : null
      },

      snapshotProcessorPlan(
        () => [storedValueChecker],
        ([itemProcessor]) =>
          (sn: { items: Record<string, unknown> }) => {
            const items = itemProcessor ? processItems(sn.items, itemProcessor) : sn.items

            return {
              ...sn,
              [modelTypeKey]: modelInfo.name,
              items,
            }
          },
        true
      ),

      snapshotProcessorPlan(
        () => [storedValueChecker],
        ([itemProcessor]) =>
          itemProcessor
            ? (sn: { items: Record<string, unknown>; [modelTypeKey]?: string }) => {
                return {
                  ...sn,
                  items: processItems(sn.items, itemProcessor),
                }
              }
            : undefined
      )
    )

    return thisTc
  }, typeInfoGen) as any
}

/**
 * `types.objectMap` type info.
 */
export class ObjectMapTypeInfo extends TypeInfo {
  readonly kind = "objectMap"
  readonly valueType: AnyStandardType

  get valueTypeInfo(): TypeInfo {
    return getTypeInfo(this.valueType)
  }

  constructor(thisType: AnyStandardType, valueType: AnyStandardType) {
    super(thisType)
    this.valueType = valueType
  }
}
