import type { NodePath } from '@babel/traverse';
import type { TSTypeReference } from '@babel/types';
import isReactBuiltinReference from './isReactBuiltinReference.js';

const functionComponentTypes = [
  'FunctionComponent',
  'FC',
  'VoidFunctionComponent',
  'VFC',
];

/**
 * Returns `true` if the path is a reference to one of the TypeScript types
 * React exports for function components, e.g. `React.FC<Props>`.
 */
export default function isReactFunctionComponentType(
  path: NodePath,
): path is NodePath<TSTypeReference> {
  if (!path.isTSTypeReference()) return false;

  const typeName = path.get('typeName');

  return functionComponentTypes.some((name) =>
    isReactBuiltinReference(typeName, name),
  );
}
