import {
  unwrapUtilityType,
  unwrapUtilityTypeWithInfo,
  isSupportedUtilityType,
} from '../flowUtilityTypes.js';
import { parse } from '../../../tests/utils';
import type { NodePath } from '@babel/traverse';
import type { GenericTypeAnnotation, TypeAlias } from '@babel/types';
import { describe, expect, test } from 'vitest';

describe('flowTypeUtilities', () => {
  describe('unwrapUtilityType', () => {
    test('correctly unwraps', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $ReadOnly<{ foo: string }>
      `);

      expect(unwrapUtilityType(def.get('right'))).toBe(
        (def.get('right') as NodePath<GenericTypeAnnotation>)
          .get('typeParameters')
          .get('params')[0],
      );
    });

    test('correctly unwraps double', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $ReadOnly<$ReadOnly<{ foo: string }>>
      `);

      expect(unwrapUtilityType(def.get('right'))).toBe(
        (
          (def.get('right') as NodePath<GenericTypeAnnotation>)
            .get('typeParameters')
            .get('params')[0] as NodePath<GenericTypeAnnotation>
        )
          .get('typeParameters')
          .get('params')[0],
      );
    });

    test('correctly unwraps triple', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $ReadOnly<$ReadOnly<$ReadOnly<{ foo: string }>>>
      `);

      expect(unwrapUtilityType(def.get('right'))).toBe(
        (
          (
            (def.get('right') as NodePath<GenericTypeAnnotation>)
              .get('typeParameters')
              .get('params')[0] as NodePath<GenericTypeAnnotation>
          )
            .get('typeParameters')
            .get('params')[0] as NodePath<GenericTypeAnnotation>
        )
          .get('typeParameters')
          .get('params')[0],
      );
    });
  });

  describe('isSupportedUtilityType', () => {
    test('correctly returns true for $Exact', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $Exact<{ foo: string }>
      `);

      expect(isSupportedUtilityType(def.get('right'))).toBe(true);
    });

    test('correctly returns true for $ReadOnly', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $ReadOnly<{ foo: string }>
      `);

      expect(isSupportedUtilityType(def.get('right'))).toBe(true);
    });

    test('correctly returns true for $Shape', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $Shape<{ foo: string }>
      `);

      expect(isSupportedUtilityType(def.get('right'))).toBe(true);
    });

    test('correctly returns false for invalid type', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $Homer<{ foo: string }>
      `);

      expect(isSupportedUtilityType(def.get('right'))).toBe(false);
    });

    test('correctly returns false for QualifiedTypeIdentifier', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $Homer.Marge<{ foo: string }>
      `);

      expect(isSupportedUtilityType(def.get('right'))).toBe(false);
    });
  });

  describe('unwrapUtilityTypeWithInfo', () => {
    test('reports optional true for $Shape and nested wrappers', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $ReadOnly<$Shape<{ foo: string }>>
      `);

      const result = unwrapUtilityTypeWithInfo(def.get('right'));

      expect(result.optional).toBe(true);
      expect(result.path).toBe(
        (
          (def.get('right') as NodePath<GenericTypeAnnotation>)
            .get('typeParameters')
            .get('params')[0] as NodePath<GenericTypeAnnotation>
        )
          .get('typeParameters')
          .get('params')[0],
      );
    });

    test('reports optional false for $ReadOnly and $Exact', () => {
      const def = parse.statement<TypeAlias>(`
        type A = $ReadOnly<$Exact<{ foo: string }>>
      `);

      expect(unwrapUtilityTypeWithInfo(def.get('right')).optional).toBe(false);
    });
  });
});
