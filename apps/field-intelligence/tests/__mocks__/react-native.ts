import React from 'react';

export const StyleSheet = {
  create: <T extends Record<string, unknown>>(styles: T): T => styles,
};

export const Platform = { OS: 'android' };

export const AppState = {
  addEventListener: () => ({ remove: () => {} }),
};

export const Alert = {
  alert: () => {},
};

export const View = ({ children, ...props }: { children?: React.ReactNode; [k: string]: unknown }) =>
  React.createElement('div', props, children);

export const SafeAreaView = View;
export const ScrollView = View;
export const KeyboardAvoidingView = View;
export const Image = ({ source, ...props }: { source?: { uri?: string }; [k: string]: unknown }) =>
  React.createElement('img', { src: source?.uri ?? '', ...props });

export const Text = ({ children, ...props }: { children?: React.ReactNode; [k: string]: unknown }) =>
  React.createElement('span', props, children);

export const ActivityIndicator = () => React.createElement('span', { 'data-testid': 'spinner' }, 'Loading');

export const Pressable = ({
  children,
  onPress,
  disabled,
  accessibilityLabel,
  ...props
}: {
  children?: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  [k: string]: unknown;
}) =>
  React.createElement(
    'button',
    {
      type: 'button',
      disabled,
      'aria-label': accessibilityLabel,
      onClick: disabled ? undefined : onPress,
      ...props,
    },
    children,
  );

export const TextInput = ({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  ...props
}: {
  value?: string;
  onChangeText?: (t: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  [k: string]: unknown;
}) =>
  React.createElement('input', {
    value: value ?? '',
    placeholder,
    'aria-label': accessibilityLabel,
    onChange: (e: { target: { value: string } }) => onChangeText?.(e.target.value),
    ...props,
  });
