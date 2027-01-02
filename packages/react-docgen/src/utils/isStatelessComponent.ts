import isReactCreateElementCall from './isReactCreateElementCall.js';
import isReactCloneElementCall from './isReactCloneElementCall.js';
import isReactChildrenElementCall from './isReactChildrenElementCall.js';
import type { NodePath } from '@babel/traverse';
import type { StatelessComponentNode } from '../resolver/index.js';
import findFunctionReturn from './findFunctionReturn.js';
import getTypeAnnotation from './getTypeAnnotation.js';
import isReactFunctionComponentType from './isReactFunctionComponentType.js';
import type { CallExpression, JSXElement, JSXFragment } from '@babel/types';

const validPossibleStatelessComponentTypes = [
  'ArrowFunctionExpression',
  'FunctionDeclaration',
  'FunctionExpression',
  'ObjectMethod',
];

function isJSXElementOrReactCall(
  path: NodePath,
): path is NodePath<CallExpression | JSXElement | JSXFragment> {
  return (
    path.isJSXElement() ||
    path.isJSXFragment() ||
    (path.isCallExpression() &&
      (isReactCreateElementCall(path) ||
        isReactCloneElementCall(path) ||
        isReactChildrenElementCall(path)))
  );
}

/**
 * Returns `true` if the function is directly assigned to a variable typed as a
 * React function component, e.g. `const Foo: React.FC = () => null`.
 */
function isTypedAsFunctionComponent(path: NodePath): boolean {
  const { parentPath } = path;

  if (!parentPath?.isVariableDeclarator()) return false;

  const typeAnnotation = getTypeAnnotation(parentPath.get('id'));

  return Boolean(
    typeAnnotation && isReactFunctionComponentType(typeAnnotation),
  );
}

/**
 * Returns `true` if the path represents a function which returns a JSXElement
 * or which is explicitly typed as a React function component
 */
export default function isStatelessComponent(
  path: NodePath,
): path is NodePath<StatelessComponentNode> {
  if (!path.inType(...validPossibleStatelessComponentTypes)) {
    return false;
  }

  const foundPath = findFunctionReturn(path, isJSXElementOrReactCall);

  return Boolean(foundPath) || isTypedAsFunctionComponent(path);
}
