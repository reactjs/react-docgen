import getTypeArguments from './getTypeArguments.js';
import type { NodePath } from '@babel/traverse';
import type Documentation from '../Documentation.js';
import getMemberValuePath from './getMemberValuePath.js';
import getTypeAnnotation from './getTypeAnnotation.js';
import getTypeParameters from './getTypeParameters.js';
import isReactComponentClass from './isReactComponentClass.js';
import isReactForwardRefCall from './isReactForwardRefCall.js';
import resolveGenericTypeAnnotation, {
  resolveGenericTypeAnnotationWithInfo,
} from './resolveGenericTypeAnnotation.js';
import resolveToValue from './resolveToValue.js';
import type { TypeParameters } from './getTypeParameters.js';
import type {
  FlowType,
  InterfaceDeclaration,
  InterfaceExtends,
  TSExpressionWithTypeArguments,
  TSInterfaceDeclaration,
  TSType,
  TSTypeParameterDeclaration,
  TSTypeParameterInstantiation,
  TypeParameterDeclaration,
  ClassDeclaration,
  ClassExpression,
  TypeParameterInstantiation,
  VariableDeclarator,
} from '@babel/types';
import getTypeIdentifier from './getTypeIdentifier.js';
import isReactBuiltinReference from './isReactBuiltinReference.js';
import unwrapBuiltinTSPropTypes from './unwrapBuiltinTSPropTypes.js';

function getStatelessPropsPath(
  componentDefinition: NodePath,
): NodePath | undefined {
  if (!componentDefinition.isFunction()) return;

  return componentDefinition.get('params')[0];
}

function getForwardRefGenericsType(
  componentDefinition: NodePath,
): NodePath<TSType> | null {
  const typeParameters = getTypeArguments(componentDefinition);

  if (typeParameters.isTSTypeParameterInstantiation()) {
    const params = typeParameters.get('params');

    return params[1] ?? null;
  }

  return null;
}

function findAssignedVariableType(
  componentDefinition: NodePath,
): NodePath | null {
  const variableDeclarator = componentDefinition.findParent((path) =>
    path.isVariableDeclarator(),
  ) as NodePath<VariableDeclarator> | null;

  if (!variableDeclarator) return null;

  const typeAnnotation = getTypeAnnotation(variableDeclarator.get('id'));

  if (!typeAnnotation) return null;

  if (typeAnnotation.isTSTypeReference()) {
    const typeName = typeAnnotation.get('typeName');

    if (
      isReactBuiltinReference(typeName, 'FunctionComponent') ||
      isReactBuiltinReference(typeName, 'FC') ||
      isReactBuiltinReference(typeName, 'VoidFunctionComponent') ||
      isReactBuiltinReference(typeName, 'VFC')
    ) {
      const typeParameters = getTypeArguments(typeAnnotation);

      if (typeParameters.isTSTypeParameterInstantiation()) {
        return typeParameters.get('params')[0] ?? null;
      }
    }
  }

  return null;
}

/**
 * Finds the props type of a class extending a mixin call, e.g.
 * `class X extends withFoo(React.Component<Props>) {}`.
 */
function getMixinSuperClassPropsPath(
  classDefinition: NodePath<ClassDeclaration | ClassExpression>,
): NodePath | null {
  const superClass = classDefinition.get('superClass');

  if (!superClass.isCallExpression()) return null;

  const [baseClass] = superClass.get('arguments');

  if (!baseClass?.isTSInstantiationExpression()) return null;

  const expression = baseClass.get('expression');

  if (
    !isReactBuiltinReference(expression, 'Component') &&
    !isReactBuiltinReference(expression, 'PureComponent')
  ) {
    return null;
  }

  const typeParameters = getTypeArguments(baseClass);

  if (!typeParameters.hasNode()) return null;

  return typeParameters.get('params')[0] ?? null;
}

/**
 * Given an React component (stateless or class) tries to find
 * flow or TS types for the props. It may find multiple types.
 * If not found or it is not one of the supported component types,
 *  this function returns an empty array.
 */
export default (componentDefinition: NodePath): NodePath[] => {
  const typePaths: NodePath[] = [];

  if (isReactComponentClass(componentDefinition)) {
    const superTypes = componentDefinition.get(
      'superTypeArguments' in componentDefinition.node
        ? 'superTypeArguments'
        : 'superTypeParameters',
    ) as NodePath<
      | TSTypeParameterInstantiation
      | TypeParameterInstantiation
      | null
      | undefined
    >;

    if (superTypes.hasNode()) {
      const params = superTypes.get('params');

      if (params.length >= 1) {
        const propsTypePath = params[params.length === 3 ? 1 : 0];

        if (propsTypePath) {
          typePaths.push(propsTypePath);
        }
      }
    } else {
      const mixinPropsPath = getMixinSuperClassPropsPath(componentDefinition);

      if (mixinPropsPath) {
        typePaths.push(mixinPropsPath);
      } else {
        const propsMemberPath = getMemberValuePath(
          componentDefinition,
          'props',
        );

        if (!propsMemberPath) {
          return [];
        }

        const typeAnnotation = getTypeAnnotation(propsMemberPath.parentPath);

        if (typeAnnotation) {
          typePaths.push(typeAnnotation);
        }
      }
    }
  } else {
    if (isReactForwardRefCall(componentDefinition)) {
      const genericTypeAnnotation =
        getForwardRefGenericsType(componentDefinition);

      if (genericTypeAnnotation) {
        typePaths.push(genericTypeAnnotation);
      }

      const [forwardRefArgument] = componentDefinition.get('arguments');

      if (forwardRefArgument) {
        componentDefinition = resolveToValue(forwardRefArgument);
      }
    }

    const propsParam = getStatelessPropsPath(componentDefinition);

    if (propsParam) {
      const typeAnnotation = getTypeAnnotation(propsParam);

      if (typeAnnotation) {
        typePaths.push(typeAnnotation);
      }
    }

    const assignedVariableType = findAssignedVariableType(componentDefinition);

    if (assignedVariableType) {
      typePaths.push(assignedVariableType);
    }
  }

  return typePaths.map((typePath) => unwrapBuiltinTSPropTypes(typePath));
};

export function applyToTypeProperties(
  documentation: Documentation,
  path: NodePath,
  callback: (
    propertyPath: NodePath,
    params: TypeParameters | null,
    optional?: boolean,
  ) => void,
  typeParams: TypeParameters | null,
  visited = new WeakSet<object>(),
  optional = false,
): void {
  if (visited.has(path.node)) return;
  visited.add(path.node);

  if (path.isObjectTypeAnnotation()) {
    path
      .get('properties')
      .forEach((propertyPath) => callback(propertyPath, typeParams, optional));
  } else if (path.isTSTypeLiteral()) {
    path
      .get('members')
      .forEach((propertyPath) => callback(propertyPath, typeParams, optional));
  } else if (path.isInterfaceDeclaration()) {
    applyExtends(documentation, path, callback, typeParams, visited, optional);

    path
      .get('body')
      .get('properties')
      .forEach((propertyPath) => callback(propertyPath, typeParams, optional));
  } else if (path.isTSInterfaceDeclaration()) {
    applyExtends(documentation, path, callback, typeParams, visited, optional);

    path
      .get('body')
      .get('body')
      .forEach((propertyPath) => callback(propertyPath, typeParams, optional));
  } else if (
    path.isIntersectionTypeAnnotation() ||
    path.isTSIntersectionType()
  ) {
    (path.get('types') as Array<NodePath<FlowType | TSType>>).forEach(
      (typesPath) =>
        applyToTypeProperties(
          documentation,
          typesPath,
          callback,
          typeParams,
          visited,
          optional,
        ),
    );
  } else if (!path.isUnionTypeAnnotation()) {
    // The react-docgen output format does not currently allow
    // for the expression of union types
    const resolved = resolveGenericTypeAnnotationWithInfo(path);

    if (resolved) {
      applyToTypeProperties(
        documentation,
        resolved.path,
        callback,
        typeParams,
        visited,
        optional || resolved.optional,
      );
    }
  }
}

function applyExtends(
  documentation: Documentation,
  path: NodePath<InterfaceDeclaration | TSInterfaceDeclaration>,
  callback: (
    propertyPath: NodePath,
    params: TypeParameters | null,
    optional?: boolean,
  ) => void,
  typeParams: TypeParameters | null,
  visited: WeakSet<object>,
  optional = false,
): void {
  const classExtends = path.get('extends');

  if (!Array.isArray(classExtends)) {
    return;
  }

  classExtends.forEach(
    (
      extendsPath: NodePath<InterfaceExtends | TSExpressionWithTypeArguments>,
    ) => {
      const resolvedPath = resolveGenericTypeAnnotation(extendsPath);

      if (resolvedPath) {
        const typeArguments = getTypeArguments(extendsPath);
        const typeParameters = resolvedPath.get('typeParameters') as NodePath<
          | TSTypeParameterDeclaration
          | TypeParameterDeclaration
          | null
          | undefined
        >;

        if (typeParameters.hasNode() && typeArguments.hasNode()) {
          typeParams = getTypeParameters(
            typeParameters,
            typeArguments,
            typeParams,
          );
        }
        applyToTypeProperties(
          documentation,
          resolvedPath,
          callback,
          typeParams,
          visited,
          optional,
        );
      } else {
        const idPath = getTypeIdentifier(extendsPath);

        if (idPath && idPath.isIdentifier()) {
          documentation.addComposes(idPath.node.name);
        }
      }
    },
  );
}
