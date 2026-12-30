import React from 'react';

type WithLabel = {
  /** Label prop */
  label: string;
};

type WithIcon = {
  /** Icon prop */
  icon?: string;
};

type WithSize = {
  /** Size prop */
  size: number;
};

type Props = {
  /** Class name prop */
  className?: string;
} & WithLabel &
  (WithIcon & WithSize);

/**
 * Props from parenthesized intersection members
 */
export default function Component(props: Props) {
  return <div />;
}
