import type { NodePath } from '@babel/traverse';
import type Documentation from '../Documentation.js';
import getMemberValuePath from './getMemberValuePath.js';
import getTypeAnnotation from './getTypeAnnotation.js';
import getTypeParameters from './getTypeParameters.js';
import getTypeArguments from './getTypeArguments.js';
import isReactComponentClass from './isReactComponentClass.js';
import isReactForwardRefCall from './isReactForwardRefCall.js';
import resolveGenericTypeAnnotation from './resolveGenericTypeAnnotation.js';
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
  const typeParameters = componentDefinition.get('typeParameters') as NodePath<
    TSTypeParameterInstantiation | null | undefined
  >;

  if (typeParameters && typeParameters.hasNode()) {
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
      const typeParameters = typeAnnotation.get('typeParameters');

      if (typeParameters.hasNode()) {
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
    const superTypes = componentDefinition.get('superTypeParameters');

    if (superTypes.hasNode()) {
      const params = superTypes.get('params');

      if (params.length >= 1) {
        // Only legacy Flow uses <DefaultProps, Props, State>. In TypeScript
        // the third argument is the snapshot type.
        const legacyFlow =
          superTypes.isTypeParameterInstantiation() && params.length === 3;
        const propsTypePath = params[legacyFlow ? 1 : 0];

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

function resolvePropsType(path: NodePath): NodePath | undefined {
  if (!path.isTSTypeReference()) return resolveGenericTypeAnnotation(path);

  const typeList = path.findParent(
    (parent) =>
      (parent.isTSTypeParameterInstantiation() ||
        parent.isTSTypeParameterDeclaration()) &&
      parent.parentPath.isClass(),
  );
  const definition = typeList?.parentPath;

  if (!definition?.isClass()) return resolveGenericTypeAnnotation(path);

  const name = path.get('typeName');
  const parameters = definition.get('typeParameters');

  if (name.isIdentifier() && parameters.isTSTypeParameterDeclaration()) {
    const parameter = parameters
      .get('params')
      .find((param) => param.node.name === name.node.name);

    // Even an unconstrained class parameter shadows outer declarations.
    if (parameter) {
      const constraint = parameter.get('constraint');

      return constraint.hasNode()
        ? unwrapBuiltinTSPropTypes(constraint)
        : undefined;
    }
  }

  if (
    typeList?.isTSTypeParameterInstantiation() &&
    typeList.node.params.length !== 3
  ) {
    return resolveGenericTypeAnnotation(path);
  }

  // Only read direct object declarations here. Following a parent type
  // or a generic alias can require substituting type arguments.
  if (!name.isIdentifier() || path.node.typeParameters) return;

  const declaration = resolveToValue(name);

  if (declaration.isTSInterfaceDeclaration()) {
    if (declaration.node.typeParameters || declaration.node.extends?.length) {
      return;
    }

    return declaration;
  }
  if (
    declaration.isTSTypeAliasDeclaration() &&
    !declaration.node.typeParameters
  ) {
    const type = declaration.get('typeAnnotation');

    if (type.isTSTypeLiteral()) return type;
  }

  return;
}

export function applyToTypeProperties(
  documentation: Documentation,
  path: NodePath,
  callback: (propertyPath: NodePath, params: TypeParameters | null) => void,
  typeParams: TypeParameters | null,
  visited = new WeakSet<object>(),
): void {
  if (visited.has(path.node)) return;
  visited.add(path.node);

  if (path.isObjectTypeAnnotation()) {
    path
      .get('properties')
      .forEach((propertyPath) => callback(propertyPath, typeParams));
  } else if (path.isTSTypeLiteral()) {
    path
      .get('members')
      .forEach((propertyPath) => callback(propertyPath, typeParams));
  } else if (path.isInterfaceDeclaration()) {
    applyExtends(documentation, path, callback, typeParams, visited);

    path
      .get('body')
      .get('properties')
      .forEach((propertyPath) => callback(propertyPath, typeParams));
  } else if (path.isTSInterfaceDeclaration()) {
    applyExtends(documentation, path, callback, typeParams, visited);

    path
      .get('body')
      .get('body')
      .forEach((propertyPath) => callback(propertyPath, typeParams));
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
        ),
    );
  } else if (!path.isUnionTypeAnnotation()) {
    // The react-docgen output format does not currently allow
    // for the expression of union types
    const typePath = resolvePropsType(path);

    if (typePath) {
      applyToTypeProperties(
        documentation,
        typePath,
        callback,
        typeParams,
        visited,
      );
    }
  }
}

function applyExtends(
  documentation: Documentation,
  path: NodePath<InterfaceDeclaration | TSInterfaceDeclaration>,
  callback: (propertyPath: NodePath, params: TypeParameters | null) => void,
  typeParams: TypeParameters | null,
  visited: WeakSet<object>,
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
        if (
          resolvedPath.has('typeParameters') &&
          extendsPath.node.typeParameters
        ) {
          typeParams = getTypeParameters(
            resolvedPath.get('typeParameters') as NodePath<
              TSTypeParameterDeclaration | TypeParameterDeclaration
            >,
            extendsPath.get('typeParameters') as NodePath<
              TSTypeParameterInstantiation | TypeParameterInstantiation
            >,
            typeParams,
          );
        }
        applyToTypeProperties(
          documentation,
          resolvedPath,
          callback,
          typeParams,
          visited,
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
