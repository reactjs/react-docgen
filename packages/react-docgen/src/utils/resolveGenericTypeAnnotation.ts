import type { NodePath } from '@babel/traverse';
import isUnreachableFlowType from '../utils/isUnreachableFlowType.js';
import resolveToValue from '../utils/resolveToValue.js';
import { unwrapUtilityTypeWithInfo } from './flowUtilityTypes.js';
import getTypeIdentifier from './getTypeIdentifier.js';

function tryResolveGenericTypeAnnotation(
  path: NodePath,
  seen: WeakSet<object>,
  state: { optional: boolean },
): NodePath | undefined {
  const unwrapped = unwrapUtilityTypeWithInfo(path);

  if (unwrapped.optional) {
    state.optional = true;
  }

  let typePath = unwrapped.path;
  const idPath = getTypeIdentifier(typePath);

  if (idPath) {
    typePath = resolveToValue(idPath);
    if (isUnreachableFlowType(typePath) || seen.has(typePath.node)) {
      return;
    }

    seen.add(typePath.node);

    if (typePath.isTypeAlias()) {
      return tryResolveGenericTypeAnnotation(
        typePath.get('right'),
        seen,
        state,
      );
    } else if (typePath.isTSTypeAliasDeclaration()) {
      return tryResolveGenericTypeAnnotation(
        typePath.get('typeAnnotation'),
        seen,
        state,
      );
    }

    return typePath;
  }

  return typePath;
}

export function resolveGenericTypeAnnotationWithInfo(
  path: NodePath,
): { path: NodePath; optional: boolean } | undefined {
  const state = { optional: false };
  const typePath = tryResolveGenericTypeAnnotation(path, new WeakSet(), state);

  if (!typePath || typePath === path) return;

  return { path: typePath, optional: state.optional };
}

/**
 * Given an React component (stateless or class) tries to find the
 * flow or ts type for the props. If not found or not one of the supported
 * component types returns undefined.
 */
export default function resolveGenericTypeAnnotation(
  path: NodePath,
): NodePath | undefined {
  return resolveGenericTypeAnnotationWithInfo(path)?.path;
}
