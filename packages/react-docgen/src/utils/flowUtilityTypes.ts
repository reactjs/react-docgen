import type { NodePath } from '@babel/traverse';
import type { GenericTypeAnnotation } from '@babel/types';

/**
 * See `supportedUtilityTypes` for which types are supported and
 * https://flow.org/en/docs/types/utilities/ for which types are available.
 */
export function isSupportedUtilityType(
  path: NodePath,
): path is NodePath<GenericTypeAnnotation> {
  if (path.isGenericTypeAnnotation()) {
    const idPath = path.get('id');

    if (idPath.isIdentifier()) {
      const name = idPath.node.name;

      return name === '$Exact' || name === '$ReadOnly' || name === '$Shape';
    }
  }

  return false;
}

/**
 * Unwraps well known utility types and reports whether any unwrapped wrapper
 * makes properties optional (e.g. `$Shape<T>`).
 */
export function unwrapUtilityTypeWithInfo(path: NodePath): {
  path: NodePath;
  optional: boolean;
} {
  let resultPath: NodePath = path;
  let optional = false;

  while (isSupportedUtilityType(resultPath)) {
    if (resultPath.get('id').isIdentifier({ name: '$Shape' })) {
      optional = true;
    }

    const typeParameters = resultPath.get('typeParameters');

    if (!typeParameters.hasNode()) break;

    const firstParam = typeParameters.get('params')[0];

    if (!firstParam) break;

    resultPath = firstParam;
  }

  return { path: resultPath, optional };
}

/**
 * Unwraps well known utility types. For example:
 *
 *   $ReadOnly<T> => T
 *   $Shape<T> => T
 */
export function unwrapUtilityType(path: NodePath): NodePath {
  return unwrapUtilityTypeWithInfo(path).path;
}
