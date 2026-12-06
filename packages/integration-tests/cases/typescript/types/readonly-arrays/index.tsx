interface Props {
  names: readonly string[];
  pair: readonly [string, number];
  values: readonly (string | number)[];
}

export const MyComponent = ({ names, pair, values }: Props) => <div />;
