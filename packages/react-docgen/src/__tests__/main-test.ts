import { builtinHandlers, parse, ERROR_CODES } from '../main.js';
import { describe, expect, test } from 'vitest';

// TODO make fixtures out of them?
describe('main', () => {
  function testMain(source: string) {
    test('parses with default resolver/handlers', () => {
      const docs = parse(source);

      expect(docs).toMatchSnapshot();
    });

    test('parses with custom handlers', () => {
      const docs = parse(source, {
        handlers: [builtinHandlers.componentDocblockHandler],
      });

      expect(docs).toMatchSnapshot();
    });
  }

  describe('React.createClass', () => {
    testMain(`
      var React = require("react");
      var PropTypes = React.PropTypes;

      var defaultProps = {
        foo: true,
      };
      var propTypes =  {
        /**
         * Example prop description
         */
        foo: PropTypes.bool
      };

      /**
       * Example component description
       */
      var Component = React.createClass({
        displayName: 'ABC',
        propTypes,
        getDefaultProps: function() {
          return defaultProps;
        }
      });
      module.exports = Component
    `);
  });

  test('documents the constraint of the class props type parameter', () => {
    const [doc] = parse(
      `
        import { Component } from 'react';
        interface Props {
          /** Display label */
          label: string;
          count?: number;
        }
        export default class Card<S extends { busy: boolean }, P extends Props>
          extends Component<P, S, number> {
          render() { return null; }
        }
      `,
      { filename: 'Card.tsx' },
    );

    expect(doc?.props).toEqual({
      label: {
        description: 'Display label',
        required: true,
        tsType: { name: 'string' },
      },
      count: { description: '', required: false, tsType: { name: 'number' } },
    });
  });

  test('resolves props constraints in the class scope', () => {
    const [doc] = parse(
      `
        import React from 'react';
        interface T { unrelated: number }
        interface Named { name: string }
        export default class Card<T extends Named, P extends T & { id: number }>
          extends React.PureComponent<P> {
          render() { return null; }
        }
      `,
      { filename: 'Card.tsx' },
    );

    expect(Object.keys(doc?.props ?? {})).toEqual(['name', 'id']);
  });

  test.each(['WithId<Props>', 'Inherited'])(
    'does not resolve generic alias parameters as outer props in %s',
    (constraint) => {
      const [doc] = parse(
        `
          import React from 'react';
          interface V { unrelated: string }
          interface Props { name: string }
          type WithId<V> = V & { id: number };
          interface Inherited extends WithId<Props> { own: boolean }
          export default class Card<P extends ${constraint}>
            extends React.Component<P> {
            render() { return null; }
          }
        `,
        { filename: 'Card.tsx' },
      );

      expect(doc?.props).toBeUndefined();
    },
  );

  describe('Class definition', () => {
    testMain(`
      const React = require("react");
      const PropTypes = React.PropTypes;

      const defaultProps = {
        foo: true,
      };
      const propTypes =  {
        /**
         * Example prop description
         */
        foo: PropTypes.bool
      };

      /**
       * Example component description
       */
      export default class Component extends React.Component {
        static propTypes = propTypes;
        // ...
      }
      Component.defaultProps = defaultProps;
      Component.displayName = 'ABC';
    `);
  });

  describe('Stateless Component definition: ArrowFunctionExpression', () => {
    testMain(`
      import React, {PropTypes} from "react";

      const defaultProps = {
        foo: true,
      };
      const propTypes =  {
        /**
         * Example prop description
         */
        foo: PropTypes.bool
      };

      /**
        * Example component description
        */
      let Component = props => <div />;
      Component.displayName = 'ABC';
      Component.defaultProps = defaultProps;
      Component.propTypes = propTypes;

      export default Component;
    `);
  });

  describe('Stateless Component definition: FunctionDeclaration', () => {
    testMain(`
      import React, {PropTypes} from "react";

      const defaultProps = {
        foo: true,
      };
      const propTypes =  {
        /**
         * Example prop description
         */
        foo: PropTypes.bool
      };

      /**
      * Example component description
      */
      function Component (props) {
        return <div />;
      }

      Component.displayName = 'ABC';
      Component.defaultProps = defaultProps;
      Component.propTypes = propTypes;

      export default Component;
    `);
  });

  describe('Stateless Component definition: FunctionExpression', () => {
    testMain(`
      import React, {PropTypes} from "react";

      const defaultProps = {
        foo: true,
      };
      const propTypes =  {
        /**
         * Example prop description
         */
        foo: PropTypes.bool
      };

      /**
      * Example component description
      */
      let Component = function(props) {
        return React.createElement('div', null);
      }

      Component.displayName = 'ABC';
      Component.defaultProps = defaultProps;
      Component.propTypes = propTypes;

      export default Component;
    `);
  });

  describe('Stateless Component definition', () => {
    test('is not so greedy', () => {
      const source = `
        import React, {PropTypes} from "react";

        /**
        * Example component description
        */
        let NotAComponent = function(props) {
          let HiddenComponent = () => React.createElement('div', null);

          return 7;
        }

        NotAComponent.displayName = 'ABC';
        NotAComponent.defaultProps = {
            foo: true
        };

        NotAComponent.propTypes = {
          /**
          * Example prop description
          */
          foo: PropTypes.bool
        };

        export default NotAComponent;
      `;

      expect(() => parse(source)).toThrow(
        expect.objectContaining({
          code: ERROR_CODES.MISSING_DEFINITION,
        }),
      );
    });
  });
});
