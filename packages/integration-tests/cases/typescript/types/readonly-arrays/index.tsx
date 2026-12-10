type Names = readonly string[];
type Pair = readonly [string, number];
type Tree = { children: readonly Tree[] };

interface Props {
  names: readonly string[];
  pair: readonly [string, number];
  values: readonly (string | number)[];
  namesAlias: Names;
  pairAlias: Pair;
  tree: Tree;
}

export const MyComponent = ({ names, pair, values }: Props) => <div />;
